import dotenv from 'dotenv';
import mongoose from 'mongoose';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { calculateBillTotals } from '../config/rates.js';
import Bill from '../models/Bill.js';
import MenuItem from '../models/MenuItem.js';
import Order from '../models/Order.js';
import Shift from '../models/Shift.js';
import Table from '../models/Table.js';
import User from '../models/User.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function createRng(seed = 20261216) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickRandom(rng, list) {
  return list[Math.floor(rng() * list.length)];
}

function randomInt(rng, min, max) {
  return Math.floor(rng() * (max - min + 1)) + min;
}

function pickOrderTimeOnDay(rng, dayDate) {
  const roll = rng();
  let hour;
  let minute;

  if (roll < 0.38) {
    // Lunch peak: 12:00 - 14:45
    const totalMins = randomInt(rng, 12 * 60, 14 * 60 + 45);
    hour = Math.floor(totalMins / 60);
    minute = totalMins % 60;
  } else if (roll < 0.86) {
    // Dinner peak: 19:00 - 22:15
    const totalMins = randomInt(rng, 19 * 60, 22 * 60 + 15);
    hour = Math.floor(totalMins / 60);
    minute = totalMins % 60;
  } else {
    // Off-peak afternoon/early evening: 15:00 - 18:45
    const totalMins = randomInt(rng, 15 * 60, 18 * 60 + 45);
    hour = Math.floor(totalMins / 60);
    minute = totalMins % 60;
  }

  const seatedAt = new Date(dayDate);
  seatedAt.setHours(hour, minute, randomInt(rng, 0, 59), 0);
  return seatedAt;
}

function addDays(baseDate, deltaDays) {
  const d = new Date(baseDate);
  d.setDate(d.getDate() + deltaDays);
  return d;
}

function distributeOrderCountsAcross60Days(rng, totalOrders = 200, referenceDate = new Date()) {
  const days = [];
  let totalWeight = 0;

  for (let offset = 59; offset >= 0; offset -= 1) {
    const dayDate = addDays(referenceDate, -offset);
    dayDate.setHours(0, 0, 0, 0);
    const dayOfWeek = dayDate.getDay(); // 0=Sun, 5=Fri, 6=Sat

    let weight = 1.0;
    if (dayOfWeek === 5) weight = 1.45;
    if (dayOfWeek === 0 || dayOfWeek === 6) weight = 2.3;

    days.push({ dayDate, weight, count: 0 });
    totalWeight += weight;
  }

  let assigned = 0;
  for (const day of days) {
    day.count = Math.floor((day.weight / totalWeight) * totalOrders);
    assigned += day.count;
  }

  // Distribute remaining orders weighted toward weekends/peaks
  while (assigned < totalOrders) {
    let pick = rng() * totalWeight;
    for (const day of days) {
      pick -= day.weight;
      if (pick <= 0) {
        day.count += 1;
        assigned += 1;
        break;
      }
    }
  }

  return days;
}

export async function seedDatabase({ mongoUri = process.env.MONGO_URI } = {}) {
  if (!mongoUri) {
    throw new Error('MONGO_URI is required to run the seed script.');
  }

  await mongoose.connect(mongoUri);
  console.log(`Connected to MongoDB: ${mongoose.connection.host}`);

  try {
    await Promise.all([
      Bill.deleteMany({}),
      Order.deleteMany({}),
      Shift.deleteMany({}),
      MenuItem.deleteMany({}),
      Table.deleteMany({}),
      User.deleteMany({}),
    ]);

    const defaultPassword = 'Password123!';

    const staffDocs = await User.create([
      {
        name: 'Aarav Mehta',
        email: 'admin@restaurant.local',
        password: defaultPassword,
        role: 'admin',
        phone: '555-0101',
        specialty: 'Operations',
        salary: 72000,
        isActive: true,
      },
      {
        name: 'Priya Nair',
        email: 'manager@restaurant.local',
        password: defaultPassword,
        role: 'manager',
        phone: '555-0102',
        specialty: 'Floor & Inventory',
        salary: 58000,
        isActive: true,
      },
      {
        name: 'Marco Rossi',
        email: 'chef@restaurant.local',
        password: defaultPassword,
        role: 'chef',
        phone: '555-0103',
        specialty: 'Grill & Continental',
        salary: 52000,
        isActive: true,
      },
      {
        name: 'Elena Gomez',
        email: 'waiter@restaurant.local',
        password: defaultPassword,
        role: 'waiter',
        phone: '555-0104',
        specialty: 'Dining Service',
        salary: 34000,
        isActive: true,
      },
      {
        name: 'Samir Patel',
        email: 'cleaner@restaurant.local',
        password: defaultPassword,
        role: 'cleaner',
        phone: '555-0105',
        specialty: 'Sanitation & Reset',
        salary: 28000,
        isActive: true,
      },
      {
        name: 'Maya Lin',
        email: 'cashier@restaurant.local',
        password: defaultPassword,
        role: 'cashier',
        phone: '555-0106',
        specialty: 'Billing & POS',
        salary: 36000,
        isActive: true,
      },
    ]);

    const byRole = Object.fromEntries(staffDocs.map((u) => [u.role, u]));

    const tables = await Table.insertMany([
      {
        tableNumber: 'T1',
        capacity: 2,
        zone: 'Window',
        status: 'available',
        assignedWaiter: byRole.waiter._id,
        cleanedBy: byRole.cleaner._id,
      },
      {
        tableNumber: 'T2',
        capacity: 4,
        zone: 'Main Hall',
        status: 'available',
        assignedWaiter: byRole.waiter._id,
        cleanedBy: byRole.cleaner._id,
      },
      {
        tableNumber: 'T3',
        capacity: 4,
        zone: 'Main Hall',
        status: 'available',
        assignedWaiter: byRole.waiter._id,
        cleanedBy: byRole.cleaner._id,
      },
      {
        tableNumber: 'T4',
        capacity: 6,
        zone: 'Patio',
        status: 'available',
        assignedWaiter: byRole.waiter._id,
        cleanedBy: byRole.cleaner._id,
      },
      {
        tableNumber: 'T5',
        capacity: 2,
        zone: 'Patio',
        status: 'available',
        assignedWaiter: byRole.waiter._id,
        cleanedBy: byRole.cleaner._id,
      },
      {
        tableNumber: 'T6',
        capacity: 8,
        zone: 'VIP',
        status: 'available',
        assignedWaiter: byRole.waiter._id,
        cleanedBy: byRole.cleaner._id,
      },
    ]);

    const now = new Date();
    const menuItems = await MenuItem.insertMany([
      {
        name: 'Classic Margherita Pizza',
        category: 'food',
        subCategory: 'Mains',
        basePrice: 14.5,
        isSeasonal: false,
        preparedBy: byRole.chef._id,
        prepTimeMins: 18,
      },
      {
        name: 'Grilled Herb Chicken',
        category: 'food',
        subCategory: 'Mains',
        basePrice: 18.0,
        isSeasonal: false,
        preparedBy: byRole.chef._id,
        prepTimeMins: 22,
      },
      {
        name: 'Garlic Parmesan Fries',
        category: 'food',
        subCategory: 'Starters',
        basePrice: 7.5,
        isSeasonal: false,
        preparedBy: byRole.chef._id,
        prepTimeMins: 10,
      },
      {
        name: 'Crisp Caesar Salad',
        category: 'food',
        subCategory: 'Starters',
        basePrice: 10.0,
        isSeasonal: false,
        preparedBy: byRole.chef._id,
        prepTimeMins: 8,
      },
      {
        name: 'Wild Mushroom Risotto',
        category: 'food',
        subCategory: 'Mains',
        basePrice: 16.5,
        isSeasonal: false,
        preparedBy: byRole.chef._id,
        prepTimeMins: 20,
      },
      {
        name: 'Chocolate Lava Cake',
        category: 'food',
        subCategory: 'Desserts',
        basePrice: 8.5,
        isSeasonal: false,
        preparedBy: byRole.chef._id,
        prepTimeMins: 14,
      },
      {
        name: 'Truffle Butternut Soup',
        category: 'food',
        subCategory: 'Starters',
        basePrice: 11.0,
        isSeasonal: true,
        seasonalPrice: 9.5,
        seasonStart: addDays(now, -20),
        seasonEnd: addDays(now, 25),
        preparedBy: byRole.chef._id,
        prepTimeMins: 12,
      },
      {
        name: 'Mango Glazed Salmon',
        category: 'food',
        subCategory: 'Mains',
        basePrice: 22.0,
        isSeasonal: true,
        seasonalPrice: 19.5,
        seasonStart: addDays(now, 45),
        seasonEnd: addDays(now, 105),
        preparedBy: byRole.chef._id,
        prepTimeMins: 20,
      },
      {
        name: 'Fresh Lime Soda',
        category: 'beverage',
        subCategory: 'Mocktails',
        basePrice: 4.5,
        isSeasonal: false,
        preparedBy: byRole.chef._id,
        prepTimeMins: 4,
      },
      {
        name: 'Iced Caramel Latte',
        category: 'beverage',
        subCategory: 'Coffee',
        basePrice: 5.5,
        isSeasonal: false,
        preparedBy: byRole.chef._id,
        prepTimeMins: 5,
      },
      {
        name: 'Sparkling Mineral Water',
        category: 'beverage',
        subCategory: 'Soft Drinks',
        basePrice: 3.5,
        isSeasonal: false,
        preparedBy: byRole.chef._id,
        prepTimeMins: 2,
      },
      {
        name: 'Spiced Berry Cooler',
        category: 'beverage',
        subCategory: 'Seasonal Drinks',
        basePrice: 7.0,
        isSeasonal: true,
        seasonalPrice: 5.75,
        seasonStart: addDays(now, -15),
        seasonEnd: addDays(now, 30),
        preparedBy: byRole.chef._id,
        prepTimeMins: 5,
      },
    ]);

    const foodItems = menuItems.filter((item) => item.category === 'food');
    const beverageItems = menuItems.filter((item) => item.category === 'beverage');

    const rng = createRng(20261216);
    const daySchedule = distributeOrderCountsAcross60Days(rng, 200, now);
    const paymentMethods = ['card', 'cash', 'upi', 'card'];

    const orderPayloads = [];
    for (const { dayDate, count } of daySchedule) {
      for (let i = 0; i < count; i += 1) {
        const table = pickRandom(rng, tables);
        const partySize = randomInt(rng, 1, table.capacity);
        const seatedAt = pickOrderTimeOnDay(rng, dayDate);
        const stayMinutes = randomInt(rng, 35, 80);
        const settledAt = new Date(seatedAt.getTime() + stayMinutes * 60 * 1000);

        const items = [];
        const foodCount = randomInt(rng, 1, 3);
        const bevCount = randomInt(rng, 1, 2);

        for (let f = 0; f < foodCount; f += 1) {
          const item = pickRandom(rng, foodItems);
          items.push({
            menuItem: item._id,
            name: item.name,
            category: item.category,
            price: item.currentPrice,
            quantity: randomInt(rng, 1, 2),
            status: 'served',
            chef: byRole.chef._id,
          });
        }

        for (let b = 0; b < bevCount; b += 1) {
          const item = pickRandom(rng, beverageItems);
          items.push({
            menuItem: item._id,
            name: item.name,
            category: item.category,
            price: item.currentPrice,
            quantity: randomInt(rng, 1, 2),
            status: 'served',
            chef: byRole.chef._id,
          });
        }

        orderPayloads.push({
          table: table._id,
          waiter: byRole.waiter._id,
          partySize,
          items,
          status: 'settled',
          seatedAt,
          settledAt,
        });
      }
    }

    orderPayloads.sort((a, b) => a.seatedAt - b.seatedAt);
    const insertedOrders = await Order.insertMany(orderPayloads);

    const billPayloads = insertedOrders.map((order, idx) => {
      let foodSubtotal = 0;
      let beverageSubtotal = 0;

      for (const item of order.items) {
        const lineTotal = item.price * item.quantity;
        if (item.category === 'food') {
          foodSubtotal += lineTotal;
        } else {
          beverageSubtotal += lineTotal;
        }
      }

      const discount = idx % 10 === 0 ? 5 : 0;
      const totals = calculateBillTotals({ foodSubtotal, beverageSubtotal, discount });

      return {
        order: order._id,
        billNumber: `BILL-${String(idx + 1).padStart(4, '0')}`,
        ...totals,
        paymentMethod: pickRandom(rng, paymentMethods),
        paymentStatus: 'paid',
        generatedBy: byRole.cashier._id,
        paidAt: order.settledAt,
      };
    });

    const insertedBills = await Bill.insertMany(billPayloads);

    const todayMidnight = new Date(now);
    todayMidnight.setHours(0, 0, 0, 0);

    const shiftPayloads = staffDocs.map((member) => ({
      staff: member._id,
      date: todayMidnight,
      startTime: '11:00',
      endTime: '22:00',
      zone: member.role === 'chef' ? 'Kitchen' : member.role === 'cashier' ? 'Counter' : 'Main Hall',
      status: 'scheduled',
    }));

    const insertedShifts = await Shift.insertMany(shiftPayloads);

    console.log(
      `Seeded ${staffDocs.length} staff, ${tables.length} tables, ${menuItems.length} menu items, ${insertedOrders.length} orders, ${insertedBills.length} bills, and ${insertedShifts.length} shifts.`
    );

    return {
      staff: staffDocs.length,
      tables: tables.length,
      menuItems: menuItems.length,
      orders: insertedOrders.length,
      bills: insertedBills.length,
      shifts: insertedShifts.length,
    };
  } finally {
    await mongoose.disconnect();
  }
}

export { distributeOrderCountsAcross60Days, pickOrderTimeOnDay };

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  seedDatabase().catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  });
}
