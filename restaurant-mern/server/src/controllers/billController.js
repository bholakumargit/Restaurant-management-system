import Bill, { PAYMENT_METHODS, PAYMENT_STATUSES } from '../models/Bill.js';
import Order from '../models/Order.js';
import calculateBill from '../utils/billing.js';
import { generateBillNumber, getLocalDateStamp } from '../utils/billNumber.js';
import { markDirty } from '../utils/tableState.js';

function getTodayRangeIST() {
  const isoDate = new Intl.DateTimeFormat('en-CA', {
    timeZone: process.env.TZ || 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

  const start = new Date(`${isoDate}T00:00:00.000+05:30`);
  const end = new Date(`${isoDate}T23:59:59.999+05:30`);
  return { date: getLocalDateStamp(), start, end };
}

export async function generateBill(req, res) {
  const orderId = req.body.orderId || req.body.order;
  const {
    discountPercent = 0,
    discountAmount = 0,
    discountReason = '',
    force = false,
  } = req.body;

  if (!orderId) {
    return res.status(400).json({ error: 'orderId is required' });
  }

  const order = await Order.findById(orderId).populate('table', 'tableNumber');
  if (!order) {
    return res.status(404).json({ error: 'Order not found' });
  }

  if (order.status === 'settled' || order.status === 'cancelled') {
    return res.status(400).json({ error: `Cannot generate bill for a ${order.status} order` });
  }

  const existingBill = await Bill.findOne({ order: order._id });
  if (existingBill) {
    return res.status(409).json({ error: 'A bill already exists for this order', bill: existingBill });
  }

  const activeItems = order.items.filter((item) => item.status !== 'cancelled');
  if (activeItems.length === 0) {
    return res.status(400).json({ error: 'Cannot generate bill for an order with no active items' });
  }

  const unservedItems = activeItems.filter((item) => item.status !== 'served');
  if (unservedItems.length > 0) {
    const canForce = force === true && (req.user.role === 'manager' || req.user.role === 'admin');
    if (!canForce) {
      return res.status(400).json({
        error: 'All active order items must be served before generating a bill (manager/admin can pass force: true)',
      });
    }
  }

  const hasDiscount = Number(discountPercent) > 0 || Number(discountAmount) > 0;
  if (hasDiscount) {
    if (req.user.role !== 'manager' && req.user.role !== 'admin') {
      return res.status(403).json({
        error: 'Forbidden: only manager or admin can apply a discount',
      });
    }
    if (!String(discountReason).trim()) {
      return res.status(400).json({
        error: 'discountReason is required when applying a discount',
      });
    }
  }

  const calc = calculateBill(activeItems, { discountPercent, discountAmount });
  const billNumber = await generateBillNumber();

  const bill = await Bill.create({
    order: order._id,
    billNumber,
    tableNumber: order.table?.tableNumber || '',
    partySize: order.partySize,
    items: calc.items,
    subtotal: calc.subtotal,
    taxableFood: calc.taxableFood,
    taxableBeverage: calc.taxableBeverage,
    foodTax: calc.foodTax,
    beverageTax: calc.beverageTax,
    serviceCharge: calc.serviceCharge,
    discount: calc.discount,
    discountPercent: calc.discountPercent,
    discountReason: hasDiscount ? String(discountReason).trim() : '',
    total: calc.total,
    paymentStatus: 'pending',
    generatedBy: req.user._id,
  });

  order.status = 'billed';
  await order.save();

  return res.status(201).json({ bill });
}

export async function reopenOrder(req, res) {
  const bill = await Bill.findById(req.params.id);
  if (!bill) {
    return res.status(404).json({ error: 'Bill not found' });
  }

  if (bill.paymentStatus === 'paid') {
    return res.status(400).json({ error: 'Cannot reopen an order after the bill has been paid' });
  }

  const order = await Order.findById(bill.order);
  if (!order) {
    return res.status(404).json({ error: 'Associated order not found' });
  }

  await Bill.deleteOne({ _id: bill._id });
  order.status = 'open';
  await order.save();

  return res.status(200).json({
    message: 'Order reopened for editing',
    order,
  });
}

export async function payBill(req, res) {
  const { paymentMethod = 'card' } = req.body;

  if (!PAYMENT_METHODS.includes(paymentMethod)) {
    return res.status(400).json({ error: `Invalid paymentMethod: ${paymentMethod}` });
  }

  const paidAt = new Date();
  const bill = await Bill.findOneAndUpdate(
    { _id: req.params.id, paymentStatus: 'pending' },
    {
      $set: {
        paymentStatus: 'paid',
        paymentMethod,
        paidAt,
      },
    },
    { new: true }
  );

  if (!bill) {
    const existing = await Bill.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Bill not found' });
    }
    return res.status(409).json({
      error: `Bill cannot be paid because paymentStatus is "${existing.paymentStatus}"`,
    });
  }

  const order = await Order.findByIdAndUpdate(
    bill.order,
    { $set: { status: 'settled', settledAt: paidAt } },
    { new: true }
  );

  if (order?.table) {
    await markDirty(order.table);
  }

  return res.status(200).json({ bill, order });
}

export async function listBills(req, res) {
  const { paymentStatus, paymentMethod, from, to } = req.query;
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const filter = {};

  if (paymentStatus) {
    if (!PAYMENT_STATUSES.includes(paymentStatus)) {
      return res.status(400).json({ error: `Invalid paymentStatus: ${paymentStatus}` });
    }
    filter.paymentStatus = paymentStatus;
  }

  if (paymentMethod) {
    if (!PAYMENT_METHODS.includes(paymentMethod)) {
      return res.status(400).json({ error: `Invalid paymentMethod: ${paymentMethod}` });
    }
    filter.paymentMethod = paymentMethod;
  }

  if (from || to) {
    filter.createdAt = {};
    if (from) {
      const fromDate = new Date(from);
      if (Number.isNaN(fromDate.getTime())) {
        return res.status(400).json({ error: 'Invalid from date' });
      }
      filter.createdAt.$gte = fromDate;
    }
    if (to) {
      const toDate = new Date(to);
      if (Number.isNaN(toDate.getTime())) {
        return res.status(400).json({ error: 'Invalid to date' });
      }
      filter.createdAt.$lte = toDate;
    }
  }

  const [total, bills] = await Promise.all([
    Bill.countDocuments(filter),
    Bill.find(filter)
      .populate('order', 'status seatedAt settledAt table')
      .populate('generatedBy', 'name role')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
  ]);

  return res.status(200).json({
    bills,
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit) || 1,
  });
}

export async function getBill(req, res) {
  const bill = await Bill.findById(req.params.id)
    .populate({
      path: 'order',
      populate: [
        { path: 'table', select: 'tableNumber zone' },
        { path: 'waiter', select: 'name role' },
      ],
    })
    .populate('generatedBy', 'name role');

  if (!bill) {
    return res.status(404).json({ error: 'Bill not found' });
  }

  return res.status(200).json({ bill });
}

export async function todaySummary(req, res) {
  const { date, start, end } = getTodayRangeIST();

  const [paidBills, pendingCount] = await Promise.all([
    Bill.find({
      paymentStatus: 'paid',
      paidAt: { $gte: start, $lte: end },
    }),
    Bill.countDocuments({
      paymentStatus: 'pending',
      createdAt: { $gte: start, $lte: end },
    }),
  ]);

  const byPaymentMethod = { cash: 0, card: 0, upi: 0, other: 0 };
  let totalRevenuePaise = 0;
  let totalFoodTaxPaise = 0;
  let totalBeverageTaxPaise = 0;
  let totalServiceChargePaise = 0;
  let totalDiscountPaise = 0;

  for (const bill of paidBills) {
    const totalP = Math.round((bill.total || 0) * 100);
    totalRevenuePaise += totalP;
    totalFoodTaxPaise += Math.round((bill.foodTax || 0) * 100);
    totalBeverageTaxPaise += Math.round((bill.beverageTax || 0) * 100);
    totalServiceChargePaise += Math.round((bill.serviceCharge || 0) * 100);
    totalDiscountPaise += Math.round((bill.discount || 0) * 100);

    const method = PAYMENT_METHODS.includes(bill.paymentMethod) ? bill.paymentMethod : 'other';
    byPaymentMethod[method] = Math.round(byPaymentMethod[method] * 100 + totalP) / 100;
  }

  return res.status(200).json({
    date,
    timezone: process.env.TZ || 'Asia/Kolkata',
    paidCount: paidBills.length,
    pendingCount,
    totalRevenue: totalRevenuePaise / 100,
    totalFoodTax: totalFoodTaxPaise / 100,
    totalBeverageTax: totalBeverageTaxPaise / 100,
    totalServiceCharge: totalServiceChargePaise / 100,
    totalDiscount: totalDiscountPaise / 100,
    byPaymentMethod,
  });
}
