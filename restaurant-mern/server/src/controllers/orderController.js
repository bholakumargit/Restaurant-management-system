import mongoose from 'mongoose';
import MenuItem from '../models/MenuItem.js';
import Order, { ORDER_STATUSES } from '../models/Order.js';
import Table from '../models/Table.js';
import User from '../models/User.js';
import { markDirty } from '../utils/tableState.js';
import { getOnDutyWorkload } from '../utils/workload.js';

function computeRunningTotal(items = []) {
  let totalPaise = 0;
  for (const item of items) {
    if (!item || item.status === 'cancelled') continue;
    totalPaise += Math.round((Number(item.price) || 0) * 100) * (Number(item.quantity) || 1);
  }
  return totalPaise / 100;
}

function formatOrderWithTotal(orderDoc) {
  if (!orderDoc) return null;
  const obj = typeof orderDoc.toObject === 'function' ? orderDoc.toObject() : orderDoc;
  return {
    ...obj,
    runningTotal: computeRunningTotal(obj.items),
  };
}

async function resolveMenuItemsForOrder(rawItems) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return { error: { status: 400, message: 'At least one item is required' } };
  }

  const menuIds = rawItems.map((entry) => entry.menuItem || entry.menuItemId);
  if (menuIds.some((id) => !id || !mongoose.Types.ObjectId.isValid(id))) {
    return { error: { status: 400, message: 'Valid menuItem ID is required for each item' } };
  }

  // Do not use .lean() so virtual currentPrice is available
  const menuDocs = await MenuItem.find({ _id: { $in: menuIds } });
  const menuMap = new Map(menuDocs.map((doc) => [doc._id.toString(), doc]));

  const resolved = [];
  const now = new Date();

  for (const entry of rawItems) {
    const id = String(entry.menuItem || entry.menuItemId);
    const dish = menuMap.get(id);

    if (!dish) {
      return { error: { status: 404, message: `Menu item not found: ${id}` } };
    }
    if (dish.isArchived) {
      return { error: { status: 400, message: `Menu item "${dish.name}" is archived` } };
    }
    if (!dish.isAvailable) {
      const reasonSuffix = dish.unavailableReason ? ` (${dish.unavailableReason})` : '';
      return {
        error: { status: 400, message: `Menu item "${dish.name}" is currently unavailable${reasonSuffix}` },
      };
    }

    const quantity = entry.quantity === undefined ? 1 : Number(entry.quantity);
    if (!Number.isInteger(quantity) || quantity < 1) {
      return { error: { status: 400, message: `Invalid quantity for "${dish.name}"` } };
    }

    resolved.push({
      menuItem: dish._id,
      name: dish.name,
      category: dish.category,
      price: dish.currentPrice,
      quantity,
      status: 'pending',
      seasonal: Boolean(dish.isInSeason),
      note: entry.note ? String(entry.note).trim() : '',
      addedAt: now,
    });
  }

  return { items: resolved };
}

export async function listOrders(req, res) {
  const { status, table, waiter, from, to } = req.query;
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const filter = {};

  if (status) {
    if (!ORDER_STATUSES.includes(status)) {
      return res.status(400).json({ error: `Invalid order status filter: ${status}` });
    }
    filter.status = status;
  }

  if (table) filter.table = table;
  if (waiter) filter.waiter = waiter;

  if (from || to) {
    filter.seatedAt = {};
    if (from) {
      const fromDate = new Date(from);
      if (Number.isNaN(fromDate.getTime())) {
        return res.status(400).json({ error: 'Invalid from date' });
      }
      filter.seatedAt.$gte = fromDate;
    }
    if (to) {
      const toDate = new Date(to);
      if (Number.isNaN(toDate.getTime())) {
        return res.status(400).json({ error: 'Invalid to date' });
      }
      filter.seatedAt.$lte = toDate;
    }
  }

  const [total, orders] = await Promise.all([
    Order.countDocuments(filter),
    Order.find(filter)
      .populate('table', 'tableNumber zone capacity status')
      .populate('waiter', 'name role')
      .sort({ seatedAt: -1 })
      .skip(skip)
      .limit(limit),
  ]);

  return res.status(200).json({
    orders: orders.map(formatOrderWithTotal),
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit) || 1,
  });
}

export async function createOrder(req, res) {
  const tableId = req.body.table || req.body.tableId;
  const { partySize, items: rawItems } = req.body;

  if (!tableId || !partySize) {
    return res.status(400).json({ error: 'table and partySize are required' });
  }

  const table = await Table.findById(tableId);
  if (!table) {
    return res.status(404).json({ error: 'Table not found' });
  }

  if (table.status === 'occupied' || table.currentOrder) {
    return res.status(409).json({ error: `Table ${table.tableNumber} already has an active order` });
  }

  if (table.status === 'dirty' || table.status === 'cleaning') {
    return res.status(400).json({ error: `Table ${table.tableNumber} is currently ${table.status}` });
  }

  const parsedPartySize = Number(partySize);
  if (!Number.isInteger(parsedPartySize) || parsedPartySize < 1) {
    return res.status(400).json({ error: 'partySize must be a positive integer' });
  }

  let resolvedItems = [];
  if (rawItems !== undefined && Array.isArray(rawItems) && rawItems.length > 0) {
    const result = await resolveMenuItemsForOrder(rawItems);
    if (result.error) {
      return res.status(result.error.status).json({ error: result.error.message });
    }
    resolvedItems = result.items;
  }

  const order = await Order.create({
    table: table._id,
    waiter: req.user._id,
    partySize: parsedPartySize,
    items: resolvedItems,
    status: 'open',
    seatedAt: new Date(),
  });

  table.status = 'occupied';
  table.currentOrder = order._id;
  table.assignedWaiter = req.user._id;
  table.statusChangedAt = new Date();
  await table.save();

  const populated = await Order.findById(order._id)
    .populate('table', 'tableNumber zone capacity status')
    .populate('waiter', 'name role');

  return res.status(201).json({ order: formatOrderWithTotal(populated) });
}

export async function getTableOrder(req, res) {
  const { tableId } = req.params;
  const table = await Table.findById(tableId);
  if (!table) {
    return res.status(404).json({ error: 'Table not found' });
  }

  let order = null;
  if (table.currentOrder) {
    order = await Order.findById(table.currentOrder)
      .populate('table', 'tableNumber zone capacity status')
      .populate('waiter', 'name role')
      .populate('items.chef', 'name role');
  }

  if (!order) {
    order = await Order.findOne({
      table: table._id,
      status: { $in: ['open', 'billed'] },
    })
      .sort({ seatedAt: -1 })
      .populate('table', 'tableNumber zone capacity status')
      .populate('waiter', 'name role')
      .populate('items.chef', 'name role');
  }

  if (!order) {
    return res.status(404).json({ error: `No active order found for table ${table.tableNumber}` });
  }

  return res.status(200).json({ order: formatOrderWithTotal(order) });
}

export async function getOrderById(req, res) {
  const order = await Order.findById(req.params.id)
    .populate('table', 'tableNumber zone capacity status')
    .populate('waiter', 'name role')
    .populate('items.chef', 'name role');

  if (!order) {
    return res.status(404).json({ error: 'Order not found' });
  }

  return res.status(200).json({ order: formatOrderWithTotal(order) });
}

export async function kitchenBoard(req, res) {
  const openOrders = await Order.find({ status: 'open' })
    .populate('table', 'tableNumber zone')
    .populate('waiter', 'name')
    .populate('items.chef', 'name')
    .sort({ seatedAt: 1 });

  const cooking = [];
  const ready = [];

  for (const order of openOrders) {
    for (const item of order.items) {
      if (item.status !== 'pending' && item.status !== 'preparing' && item.status !== 'ready') {
        continue;
      }

      const entry = {
        orderId: order._id,
        tableId: order.table?._id || order.table,
        tableNumber: order.table?.tableNumber || '',
        zone: order.table?.zone || '',
        waiterId: order.waiter?._id ? String(order.waiter._id) : order.waiter ? String(order.waiter) : null,
        waiter: order.waiter?.name || '',
        partySize: order.partySize,
        seatedAt: order.seatedAt,
        itemId: item._id,
        menuItem: item.menuItem,
        name: item.name,
        category: item.category,
        quantity: item.quantity,
        status: item.status,
        note: item.note,
        chefId: item.chef?._id ? String(item.chef._id) : item.chef ? String(item.chef) : null,
        chef: item.chef || null,
        chefName: item.chef?.name || '',
        addedAt: item.addedAt,
        startedAt: item.startedAt,
        readyAt: item.readyAt,
      };

      if (item.status === 'ready') {
        ready.push(entry);
      } else {
        cooking.push(entry);
      }
    }
  }

  return res.status(200).json({ cooking, ready });
}

export async function addItems(req, res) {
  const order = await Order.findById(req.params.id);
  if (!order) {
    return res.status(404).json({ error: 'Order not found' });
  }

  if (order.status !== 'open') {
    return res.status(400).json({ error: `Cannot add items to an order with status "${order.status}"` });
  }

  const rawItems = Array.isArray(req.body.items)
    ? req.body.items
    : req.body.menuItem || req.body.menuItemId
      ? [req.body]
      : [];

  const result = await resolveMenuItemsForOrder(rawItems);
  if (result.error) {
    return res.status(result.error.status).json({ error: result.error.message });
  }

  order.items.push(...result.items);
  await order.save();

  const updated = await Order.findById(order._id)
    .populate('table', 'tableNumber zone capacity status')
    .populate('waiter', 'name role')
    .populate('items.chef', 'name role');

  return res.status(200).json({ order: formatOrderWithTotal(updated) });
}

export async function removeItem(req, res) {
  const { id, itemId } = req.params;
  const order = await Order.findById(id);

  if (!order) {
    return res.status(404).json({ error: 'Order not found' });
  }

  if (order.status !== 'open') {
    return res.status(400).json({ error: `Cannot remove items from an order with status "${order.status}"` });
  }

  const item = order.items.id(itemId);
  if (!item) {
    return res.status(404).json({ error: 'Order item not found' });
  }

  if (item.status === 'cancelled') {
    return res.status(400).json({ error: 'Item is already cancelled' });
  }

  if (item.status === 'served' && req.user.role !== 'manager' && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Only manager or admin can void a served item' });
  }

  const reason = req.body?.voidReason || req.body?.reason || '';
  item.status = 'cancelled';
  item.voidReason = String(reason).trim() || 'Removed by staff';

  await order.save();

  const updated = await Order.findById(order._id)
    .populate('table', 'tableNumber zone capacity status')
    .populate('waiter', 'name role')
    .populate('items.chef', 'name role');

  return res.status(200).json({ order: formatOrderWithTotal(updated) });
}

const ITEM_TRANSITIONS = {
  preparing: {
    from: ['pending'],
    roles: new Set(['chef', 'manager', 'admin']),
    timestampField: 'startedAt',
    assignChefOnStart: true,
  },
  ready: {
    from: ['preparing'],
    roles: new Set(['chef', 'manager', 'admin']),
    timestampField: 'readyAt',
    assignChefOnStart: false,
  },
  served: {
    from: ['ready'],
    roles: new Set(['waiter', 'manager', 'admin']),
    timestampField: 'servedAt',
    assignChefOnStart: false,
  },
};

export async function assignChef(req, res) {
  const { id, itemId } = req.params;
  const { chefId } = req.body || {};

  let targetChefId = null;

  if (chefId) {
    const chefUser = await User.findById(chefId);
    if (!chefUser) {
      return res.status(404).json({ error: 'Chef user not found' });
    }
    if (chefUser.role !== 'chef' || !chefUser.isActive) {
      return res.status(400).json({ error: 'Selected user is not an active chef' });
    }
    targetChefId = chefUser._id;
  } else {
    const workload = await getOnDutyWorkload(new Date());
    if (!workload.suggestedChef) {
      return res.status(400).json({ error: 'No on-duty chef available for auto-assignment' });
    }
    targetChefId = workload.suggestedChef.staffId;
  }

  const result = await Order.updateOne(
    {
      _id: id,
      status: 'open',
      items: {
        $elemMatch: {
          _id: itemId,
          status: 'pending',
        },
      },
    },
    {
      $set: {
        'items.$.chef': targetChefId,
      },
    }
  );

  if (result.modifiedCount === 0) {
    const existing = await Order.findById(id);
    if (!existing) {
      return res.status(404).json({ error: 'Order not found' });
    }
    if (existing.status !== 'open') {
      return res.status(400).json({ error: `Cannot assign chef on a "${existing.status}" order` });
    }
    const existingItem = existing.items.id(itemId);
    if (!existingItem) {
      return res.status(404).json({ error: 'Order item not found' });
    }
    if (existingItem.status !== 'pending') {
      return res.status(409).json({
        error: `Only pending items can be assigned (current status: "${existingItem.status}")`,
      });
    }
  }

  const updated = await Order.findById(id)
    .populate('table', 'tableNumber zone capacity status')
    .populate('waiter', 'name role')
    .populate('items.chef', 'name role');

  return res.status(200).json({ order: formatOrderWithTotal(updated) });
}

export async function updateItemStatus(req, res) {
  const { id, itemId } = req.params;
  const { status } = req.body;

  const transition = ITEM_TRANSITIONS[status];
  if (!transition) {
    return res.status(400).json({
      error: `Invalid target item status "${status}". Allowed transitions: preparing, ready, served`,
    });
  }

  if (!transition.roles.has(req.user.role)) {
    return res.status(403).json({
      error: `Role "${req.user.role}" is not allowed to mark items as "${status}"`,
    });
  }

  const now = new Date();
  const updateFields = {
    'items.$.status': status,
    [`items.$.${transition.timestampField}`]: now,
  };
  if (transition.assignChefOnStart && req.user.role === 'chef') {
    updateFields['items.$.chef'] = req.user._id;
  }

  const result = await Order.updateOne(
    {
      _id: id,
      status: 'open',
      items: {
        $elemMatch: {
          _id: itemId,
          status: { $in: transition.from },
        },
      },
    },
    { $set: updateFields }
  );

  if (result.modifiedCount === 0) {
    const existing = await Order.findById(id);
    if (!existing) {
      return res.status(404).json({ error: 'Order not found' });
    }
    if (existing.status !== 'open') {
      return res.status(400).json({ error: `Cannot update items on a "${existing.status}" order` });
    }
    const existingItem = existing.items.id(itemId);
    if (!existingItem) {
      return res.status(404).json({ error: 'Order item not found' });
    }
    return res.status(409).json({
      error: `Cannot move item from "${existingItem.status}" to "${status}"`,
    });
  }

  const updated = await Order.findById(id)
    .populate('table', 'tableNumber zone capacity status')
    .populate('waiter', 'name role')
    .populate('items.chef', 'name role');

  return res.status(200).json({ order: formatOrderWithTotal(updated) });
}

export async function cancelOrder(req, res) {
  const order = await Order.findById(req.params.id);
  if (!order) {
    return res.status(404).json({ error: 'Order not found' });
  }

  if (order.status === 'settled' || order.status === 'cancelled') {
    return res.status(400).json({ error: `Order is already ${order.status}` });
  }

  if (order.status === 'billed' && req.user.role !== 'manager' && req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Only manager or admin can cancel a billed order' });
  }

  const reason = req.body?.cancelReason || req.body?.reason || '';
  order.status = 'cancelled';
  order.cancelReason = String(reason).trim() || 'Cancelled by staff';

  for (const item of order.items) {
    if (item.status !== 'served' && item.status !== 'cancelled') {
      item.status = 'cancelled';
      if (!item.voidReason) {
        item.voidReason = order.cancelReason;
      }
    }
  }

  await order.save();
  await markDirty(order.table);

  const updated = await Order.findById(order._id)
    .populate('table', 'tableNumber zone capacity status')
    .populate('waiter', 'name role');

  return res.status(200).json({
    message: 'Order cancelled and table marked dirty',
    order: formatOrderWithTotal(updated),
  });
}
