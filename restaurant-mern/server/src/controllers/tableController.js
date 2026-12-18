import Order from '../models/Order.js';
import Table, { TABLE_STATUSES } from '../models/Table.js';

export async function listTables(req, res) {
  const { status, zone } = req.query;
  const filter = {};
  if (status && TABLE_STATUSES.includes(status)) {
    filter.status = status;
  }
  if (zone) {
    filter.zone = String(zone).trim();
  }

  const tables = await Table.find(filter)
    .populate('assignedWaiter', 'name role')
    .populate('cleanedBy', 'name role')
    .sort({ zone: 1, tableNumber: 1 });

  return res.status(200).json({ count: tables.length, tables });
}

export async function suggestTables(req, res) {
  const partySize = Math.max(1, Number.parseInt(req.query.partySize, 10) || 1);

  const available = await Table.find({
    status: 'available',
    capacity: { $gte: partySize },
  })
    .populate('assignedWaiter', 'name role')
    .sort({ capacity: 1, tableNumber: 1 });

  const bestFit = available.length > 0 ? available[0] : null;
  const otherFits = available.slice(1);

  return res.status(200).json({
    partySize,
    bestFit,
    otherFits,
    fits: available,
  });
}

export async function cleaningQueue(req, res) {
  const [waiting, cleaning] = await Promise.all([
    Table.find({ status: 'dirty' })
      .populate('cleanedBy', 'name role')
      .sort({ statusChangedAt: 1, updatedAt: 1 }),
    Table.find({ status: 'cleaning' })
      .populate('cleanedBy', 'name role')
      .sort({ statusChangedAt: 1, updatedAt: 1 }),
  ]);

  return res.status(200).json({ waiting, cleaning });
}

export async function createTable(req, res) {
  const { tableNumber, capacity, zone } = req.body;
  if (!tableNumber || !capacity) {
    return res.status(400).json({ error: 'tableNumber and capacity are required' });
  }

  const table = await Table.create({
    tableNumber: String(tableNumber).trim(),
    capacity: Number(capacity),
    zone: zone ? String(zone).trim() : 'Main Hall',
    status: 'available',
    statusChangedAt: new Date(),
  });

  return res.status(201).json({ table });
}

export async function updateTable(req, res) {
  const table = await Table.findById(req.params.id);
  if (!table) {
    return res.status(404).json({ error: 'Table not found' });
  }

  const { tableNumber, capacity, zone } = req.body;
  if (tableNumber !== undefined) table.tableNumber = String(tableNumber).trim();
  if (capacity !== undefined) table.capacity = Number(capacity);
  if (zone !== undefined) table.zone = String(zone).trim() || 'Main Hall';

  await table.save();
  const populated = await Table.findById(table._id)
    .populate('assignedWaiter', 'name role')
    .populate('cleanedBy', 'name role');

  return res.status(200).json({ table: populated });
}

export async function deleteTable(req, res) {
  const table = await Table.findById(req.params.id);
  if (!table) {
    return res.status(404).json({ error: 'Table not found' });
  }

  if (table.currentOrder || table.status === 'occupied') {
    return res.status(400).json({ error: 'Cannot delete an occupied table with an active order' });
  }

  await Table.deleteOne({ _id: table._id });
  return res.status(200).json({ message: 'Table deleted' });
}

export async function seatTable(req, res) {
  const partySize = Math.max(1, Number.parseInt(req.body?.partySize, 10) || 1);
  const now = new Date();

  const existing = await Table.findById(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: 'Table not found' });
  }

  if (partySize > existing.capacity) {
    return res.status(400).json({
      error: `Party size (${partySize}) exceeds table ${existing.tableNumber} capacity (${existing.capacity})`,
    });
  }

  const table = await Table.findOneAndUpdate(
    {
      _id: req.params.id,
      status: { $in: ['available', 'reserved'] },
      currentOrder: null,
    },
    {
      $set: {
        status: 'occupied',
        assignedWaiter: req.user._id,
        cleanedBy: null,
        statusChangedAt: now,
      },
    },
    { new: true }
  );

  if (!table) {
    return res.status(409).json({
      error: `Table ${existing.tableNumber} is currently ${existing.status}`,
    });
  }

  const order = await Order.create({
    table: table._id,
    waiter: req.user._id,
    partySize,
    items: [],
    status: 'open',
    seatedAt: now,
  });

  table.currentOrder = order._id;
  await table.save();

  const populated = await Table.findById(table._id)
    .populate('assignedWaiter', 'name role')
    .populate('cleanedBy', 'name role');

  return res.status(200).json({ table: populated, order });
}

export async function reserveTable(req, res) {
  const table = await Table.findOneAndUpdate(
    { _id: req.params.id, status: 'available', currentOrder: null },
    { $set: { status: 'reserved', statusChangedAt: new Date() } },
    { new: true }
  )
    .populate('assignedWaiter', 'name role')
    .populate('cleanedBy', 'name role');

  if (!table) {
    const existing = await Table.findById(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Table not found' });
    return res.status(409).json({ error: `Cannot reserve table while it is ${existing.status}` });
  }

  return res.status(200).json({ table });
}

export async function cancelReserve(req, res) {
  const table = await Table.findOneAndUpdate(
    { _id: req.params.id, status: 'reserved' },
    { $set: { status: 'available', statusChangedAt: new Date() } },
    { new: true }
  )
    .populate('assignedWaiter', 'name role')
    .populate('cleanedBy', 'name role');

  if (!table) {
    const existing = await Table.findById(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Table not found' });
    return res.status(409).json({ error: `Table ${existing.tableNumber} is not reserved` });
  }

  return res.status(200).json({ table });
}

export async function startCleaning(req, res) {
  const table = await Table.findOneAndUpdate(
    { _id: req.params.id, status: 'dirty' },
    {
      $set: {
        status: 'cleaning',
        cleanedBy: req.user._id,
        statusChangedAt: new Date(),
      },
    },
    { new: true }
  )
    .populate('assignedWaiter', 'name role')
    .populate('cleanedBy', 'name role');

  if (!table) {
    const existing = await Table.findById(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Table not found' });
    return res.status(409).json({ error: `Table ${existing.tableNumber} is currently ${existing.status}` });
  }

  return res.status(200).json({ table });
}

export async function markClean(req, res) {
  const existing = await Table.findById(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: 'Table not found' });
  }

  if (existing.status !== 'cleaning' && existing.status !== 'dirty') {
    return res.status(409).json({ error: `Table ${existing.tableNumber} is currently ${existing.status}` });
  }

  const isPrivileged = req.user.role === 'admin' || req.user.role === 'manager';
  if (
    existing.status === 'cleaning' &&
    existing.cleanedBy &&
    !existing.cleanedBy.equals(req.user._id) &&
    !isPrivileged
  ) {
    return res.status(403).json({
      error: 'Only the cleaner who started cleaning (or a manager/admin) can mark this table clean',
    });
  }

  existing.status = 'available';
  existing.cleanedBy = null;
  existing.assignedWaiter = null;
  existing.currentOrder = null;
  existing.statusChangedAt = new Date();
  await existing.save();

  return res.status(200).json({ table: existing });
}

export async function forceStatus(req, res) {
  const { status } = req.body;
  if (!TABLE_STATUSES.includes(status)) {
    return res.status(400).json({ error: `Invalid table status: ${status}` });
  }

  const table = await Table.findById(req.params.id);
  if (!table) {
    return res.status(404).json({ error: 'Table not found' });
  }

  const activeOrder = await Order.findOne({
    table: table._id,
    status: { $in: ['open', 'billed'] },
  });
  if (activeOrder) {
    return res.status(409).json({
      error: `Cannot force status on Table ${table.tableNumber} while an active order is open`,
    });
  }

  table.status = status;
  table.statusChangedAt = new Date();
  if (status === 'available') {
    table.assignedWaiter = null;
    table.cleanedBy = null;
    table.currentOrder = null;
  }
  await table.save();

  const populated = await Table.findById(table._id)
    .populate('assignedWaiter', 'name role')
    .populate('cleanedBy', 'name role');

  return res.status(200).json({ table: populated });
}
