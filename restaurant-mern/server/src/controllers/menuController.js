import MenuItem, { MENU_CATEGORIES } from '../models/MenuItem.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function round2(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function stretchToEndOfDay(rawDate) {
  const date = new Date(rawDate);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  if (typeof rawDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawDate.trim())) {
    date.setUTCHours(23, 59, 59, 999);
  } else {
    date.setHours(23, 59, 59, 999);
  }
  return date;
}

export async function listMenuItems(req, res) {
  const { category, subCategory, seasonal, available, search, archived } = req.query;
  const filter = {};

  if (archived === 'true') {
    filter.isArchived = true;
  } else if (archived !== 'all') {
    filter.isArchived = { $ne: true };
  }

  if (category) {
    if (!MENU_CATEGORIES.includes(category)) {
      return res.status(400).json({ error: `Invalid category: ${category}` });
    }
    filter.category = category;
  }

  if (subCategory) {
    filter.subCategory = new RegExp(`^${escapeRegex(String(subCategory).trim())}$`, 'i');
  }

  if (seasonal === 'true' || seasonal === 'false') {
    filter.isSeasonal = seasonal === 'true';
  }

  if (available === 'true' || available === 'false') {
    filter.isAvailable = available === 'true';
  }

  if (search && String(search).trim()) {
    const regex = new RegExp(escapeRegex(String(search).trim()), 'i');
    filter.$or = [{ name: regex }, { subCategory: regex }];
  }

  const items = await MenuItem.find(filter)
    .populate('preparedBy', 'name role specialty')
    .sort({ category: 1, subCategory: 1, name: 1 });

  return res.status(200).json({ count: items.length, items });
}

export async function getGroupedMenu(req, res) {
  const { category } = req.query;
  const filter = { isArchived: { $ne: true }, isAvailable: true };

  if (category) {
    if (!MENU_CATEGORIES.includes(category)) {
      return res.status(400).json({ error: `Invalid category: ${category}` });
    }
    filter.category = category;
  }

  const items = await MenuItem.find(filter)
    .populate('preparedBy', 'name role specialty')
    .sort({ subCategory: 1, name: 1 });

  const groups = {};
  for (const item of items) {
    const key = item.subCategory || 'Uncategorized';
    if (!groups[key]) {
      groups[key] = [];
    }
    groups[key].push(item);
  }

  return res.status(200).json({ groups });
}

export async function getSeasonalActive(req, res) {
  const now = new Date();
  const items = await MenuItem.find({
    isArchived: { $ne: true },
    isSeasonal: true,
    seasonStart: { $lte: now },
    seasonEnd: { $gte: now },
  })
    .populate('preparedBy', 'name role specialty')
    .sort({ seasonEnd: 1, name: 1 });

  const enriched = items.map((item) => {
    const obj = item.toJSON();
    const daysLeft = Math.max(0, Math.ceil((item.seasonEnd.getTime() - now.getTime()) / MS_PER_DAY));
    return {
      ...obj,
      savings: obj.savings,
      daysLeft,
    };
  });

  return res.status(200).json({ count: enriched.length, items: enriched });
}

export async function getSeasonalUpcoming(req, res) {
  const now = new Date();
  const thirtyDaysFromNow = new Date(now.getTime() + 30 * MS_PER_DAY);

  const items = await MenuItem.find({
    isArchived: { $ne: true },
    isSeasonal: true,
    seasonStart: { $gt: now, $lte: thirtyDaysFromNow },
  })
    .populate('preparedBy', 'name role specialty')
    .sort({ seasonStart: 1, name: 1 });

  const enriched = items.map((item) => {
    const obj = item.toJSON();
    const startsInDays = Math.max(
      1,
      Math.ceil((item.seasonStart.getTime() - now.getTime()) / MS_PER_DAY)
    );
    return {
      ...obj,
      startsInDays,
    };
  });

  return res.status(200).json({ count: enriched.length, items: enriched });
}

export async function getMenuItemById(req, res) {
  const item = await MenuItem.findById(req.params.id).populate(
    'preparedBy',
    'name role specialty'
  );
  if (!item) {
    return res.status(404).json({ error: 'Menu item not found' });
  }
  return res.status(200).json({ item });
}

export async function createMenuItem(req, res) {
  const item = await MenuItem.create(req.body);
  return res.status(201).json({ item });
}

export async function updateMenuItem(req, res) {
  const item = await MenuItem.findById(req.params.id);
  if (!item) {
    return res.status(404).json({ error: 'Menu item not found' });
  }

  const updatableFields = [
    'name',
    'category',
    'subCategory',
    'basePrice',
    'isSeasonal',
    'seasonalPrice',
    'seasonStart',
    'seasonEnd',
    'isAvailable',
    'unavailableReason',
    'preparedBy',
    'prepTimeMins',
  ];

  for (const field of updatableFields) {
    if (req.body[field] !== undefined) {
      item[field] = req.body[field];
    }
  }

  await item.save();
  return res.status(200).json({ item });
}

export async function setSeason(req, res) {
  const item = await MenuItem.findById(req.params.id);
  if (!item) {
    return res.status(404).json({ error: 'Menu item not found' });
  }

  const { seasonStart, seasonEnd, seasonalPrice, discountPercent } = req.body;

  if (!seasonStart || !seasonEnd) {
    return res.status(400).json({ error: 'seasonStart and seasonEnd are required' });
  }

  const startDate = new Date(seasonStart);
  const endDate = stretchToEndOfDay(seasonEnd);

  if (Number.isNaN(startDate.getTime()) || !endDate) {
    return res.status(400).json({ error: 'Invalid seasonStart or seasonEnd date' });
  }

  let computedSeasonalPrice;

  if (discountPercent !== undefined && discountPercent !== null) {
    const pct = Number(discountPercent);
    if (!Number.isFinite(pct) || pct < 1 || pct > 99) {
      return res.status(400).json({ error: 'discountPercent must be between 1 and 99' });
    }
    computedSeasonalPrice = round2(item.basePrice * (1 - pct / 100));
  } else if (seasonalPrice !== undefined && seasonalPrice !== null) {
    const parsedPrice = Number(seasonalPrice);
    if (!Number.isFinite(parsedPrice)) {
      return res.status(400).json({ error: 'seasonalPrice must be a valid number' });
    }
    computedSeasonalPrice = round2(parsedPrice);
  } else {
    return res.status(400).json({ error: 'Provide either seasonalPrice or discountPercent (1-99)' });
  }

  item.isSeasonal = true;
  item.seasonalPrice = computedSeasonalPrice;
  item.seasonStart = startDate;
  item.seasonEnd = endDate;

  await item.save();
  return res.status(200).json({ item });
}

export async function clearSeason(req, res) {
  const item = await MenuItem.findById(req.params.id);
  if (!item) {
    return res.status(404).json({ error: 'Menu item not found' });
  }

  item.isSeasonal = false;
  item.seasonalPrice = null;
  item.seasonStart = null;
  item.seasonEnd = null;

  await item.save();
  return res.status(200).json({ item });
}

export async function updateAvailability(req, res) {
  const item = await MenuItem.findById(req.params.id);
  if (!item) {
    return res.status(404).json({ error: 'Menu item not found' });
  }

  const { isAvailable, unavailableReason, reason } = req.body;
  if (typeof isAvailable !== 'boolean') {
    return res.status(400).json({ error: 'isAvailable must be a boolean' });
  }

  item.isAvailable = isAvailable;
  if (isAvailable) {
    item.unavailableReason = '';
  } else {
    item.unavailableReason = String(unavailableReason ?? reason ?? '').trim();
  }

  await item.save();
  return res.status(200).json({ item });
}

export async function archiveMenuItem(req, res) {
  const item = await MenuItem.findById(req.params.id);
  if (!item) {
    return res.status(404).json({ error: 'Menu item not found' });
  }

  item.isArchived = true;
  await item.save();
  return res.status(200).json({ message: 'Menu item archived', item });
}

export async function restoreMenuItem(req, res) {
  const item = await MenuItem.findById(req.params.id);
  if (!item) {
    return res.status(404).json({ error: 'Menu item not found' });
  }

  item.isArchived = false;
  await item.save();
  return res.status(200).json({ message: 'Menu item restored', item });
}
