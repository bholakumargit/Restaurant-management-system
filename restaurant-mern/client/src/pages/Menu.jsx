import {
  AlertTriangle,
  Archive,
  CalendarClock,
  ChefHat,
  Clock,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import api, { errorMessage } from '../api.js';
import Modal from '../components/Modal.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import usePolling from '../hooks/usePolling.js';
import { money } from '../utils/format.js';
import { dateKey, shortDate } from '../utils/time.js';

export default function Menu() {
  const { user } = useAuth();
  const isManagerOrAdmin = user?.role === 'admin' || user?.role === 'manager';
  const canToggleAvailability = isManagerOrAdmin || user?.role === 'chef';

  const [showArchived, setShowArchived] = useState(false);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');

  const [chefs, setChefs] = useState([]);
  const [dishModal, setDishModal] = useState({ open: false, dish: null });
  const [seasonModal, setSeasonModal] = useState({ open: false, dish: null });

  const fetchMenuData = useCallback(async () => {
    const [menuRes, upcomingRes] = await Promise.all([
      api.get(`/menu?archived=${showArchived ? 'all' : 'false'}`),
      isManagerOrAdmin ? api.get('/menu/seasonal/upcoming') : Promise.resolve(null),
    ]);

    return {
      items: menuRes.data?.items || [],
      upcoming: upcomingRes?.data?.items || [],
    };
  }, [showArchived, isManagerOrAdmin]);

  const { data, error, loading, reload } = usePolling(fetchMenuData, 15, [
    showArchived,
    isManagerOrAdmin,
  ]);

  useEffect(() => {
    if (!isManagerOrAdmin) return;
    api
      .get('/users?role=chef')
      .then((res) => setChefs(res.data?.users || []))
      .catch(() => {});
  }, [isManagerOrAdmin]);

  const items = useMemo(() => data?.items || [], [data]);
  const upcoming = useMemo(() => data?.upcoming || [], [data]);

  const groupedDishes = useMemo(() => {
    const term = search.trim().toLowerCase();
    const groups = new Map();

    for (const item of items) {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) continue;
      if (term) {
        const hay = `${item.name} ${item.subCategory || ''}`.toLowerCase();
        if (!hay.includes(term)) continue;
      }

      const key = item.subCategory || 'Uncategorized';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    }

    return Array.from(groups.entries());
  }, [items, search, categoryFilter]);

  async function handleToggleAvailability(dish) {
    if (!canToggleAvailability) return;
    let unavailableReason = '';
    const nextAvailable = !dish.isAvailable;

    if (!nextAvailable) {
      const prompted = window.prompt(
        `Reason for marking "${dish.name}" unavailable:`,
        dish.unavailableReason || 'Out of stock'
      );
      if (prompted === null) return;
      unavailableReason = prompted.trim();
    }

    try {
      await api.patch(`/menu/${dish._id}/availability`, {
        isAvailable: nextAvailable,
        unavailableReason,
      });
      toast.success(`${dish.name} marked ${nextAvailable ? 'available' : 'unavailable'}`);
      await reload();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function handleArchiveRestore(dish) {
    try {
      if (dish.isArchived) {
        await api.patch(`/menu/${dish._id}/restore`);
        toast.success(`Restored ${dish.name}`);
      } else {
        await api.delete(`/menu/${dish._id}`);
        toast.success(`Archived ${dish.name}`);
      }
      await reload();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  function seasonStateText(dish) {
    if (!dish.isSeasonal) return '';
    if (dish.isInSeason) {
      return `In season until ${shortDate(dish.seasonEnd)}`;
    }
    if (dish.seasonStart && new Date(dish.seasonStart) > new Date()) {
      return `Scheduled ${shortDate(dish.seasonStart)} – ${shortDate(dish.seasonEnd)}`;
    }
    return `Ended ${shortDate(dish.seasonEnd)}`;
  }

  return (
    <div className="menu-page">
      {error && (
        <div className="alert-banner alert-error" role="alert">
          <AlertTriangle size={18} />
          <span>Refresh failed: {error}</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={reload}>
            <RefreshCw size={15} />
            <span>Retry</span>
          </button>
        </div>
      )}

      {isManagerOrAdmin && upcoming.length > 0 && (
        <div className="alert-banner alert-warn">
          <CalendarClock size={18} />
          <span>
            <strong>{upcoming.length}</strong> seasonal dish(es) starting within 30 days:{' '}
            {upcoming.map((u) => `${u.name} (${shortDate(u.seasonStart)})`).join(', ')}
          </span>
        </div>
      )}

      <div className="section-header">
        <div>
          <h2>Menu Management</h2>
          <p className="muted">{items.length} dishes loaded</p>
        </div>

        <div className="header-actions">
          <button type="button" className="btn btn-outline" onClick={reload}>
            <RefreshCw size={16} />
            <span>Refresh</span>
          </button>
          {isManagerOrAdmin && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setDishModal({ open: true, dish: null })}
            >
              <Plus size={16} />
              <span>Add Dish</span>
            </button>
          )}
        </div>
      </div>

      <section className="panel menu-controls">
        <div className="search-input-wrap">
          <Search size={16} />
          <input
            type="search"
            placeholder="Search menu..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="chip-row">
          {['all', 'food', 'beverage'].map((cat) => (
            <button
              key={cat}
              type="button"
              className={`filter-chip ${categoryFilter === cat ? 'active' : ''}`}
              onClick={() => setCategoryFilter(cat)}
            >
              {cat}
            </button>
          ))}
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
            />
            <span>Show archived</span>
          </label>
        </div>
      </section>

      {loading && !data ? (
        <div className="panel">
          <p className="muted">Loading menu...</p>
        </div>
      ) : groupedDishes.length === 0 ? (
        <div className="panel">
          <p className="muted">No dishes match your filters.</p>
        </div>
      ) : (
        <div className="menu-sections">
          {groupedDishes.map(([subCat, list]) => (
            <section key={subCat} className="panel">
              <h3>
                {subCat} ({list.length})
              </h3>
              <div className="menu-rows">
                {list.map((dish) => (
                  <article
                    key={dish._id}
                    className={`menu-row ${dish.isArchived ? 'is-archived' : ''}`}
                  >
                    <div className="menu-row-main">
                      <div className="menu-row-title">
                        <strong>{dish.name}</strong>
                        <span className="role-badge">{dish.category}</span>
                        {dish.isSeasonal && (
                          <span className="season-pill">
                            <Sparkles size={12} />
                            <span>{seasonStateText(dish)}</span>
                          </span>
                        )}
                        {dish.isArchived && <span className="muted">(Archived)</span>}
                      </div>

                      <div className="menu-row-meta">
                        <span className="dish-price-wrap">
                          {dish.isInSeason && (
                            <s className="dish-base-price">{money(dish.basePrice)}</s>
                          )}
                          <strong className="dish-price">{money(dish.currentPrice)}</strong>
                        </span>
                        <span>
                          · <Clock size={12} /> {dish.prepTimeMins ?? 15}m
                        </span>
                        {dish.preparedBy?.name && (
                          <span>
                            · <ChefHat size={12} /> {dish.preparedBy.name}
                          </span>
                        )}
                        {!dish.isAvailable && dish.unavailableReason && (
                          <span className="unavail-reason">· {dish.unavailableReason}</span>
                        )}
                      </div>
                    </div>

                    <div className="menu-row-actions">
                      {canToggleAvailability && (
                        <label className="switch-label">
                          <input
                            type="checkbox"
                            className="switch-input"
                            checked={Boolean(dish.isAvailable)}
                            onChange={() => handleToggleAvailability(dish)}
                          />
                          <span className="switch-track" />
                          <span>{dish.isAvailable ? 'Available' : 'Unavailable'}</span>
                        </label>
                      )}

                      {isManagerOrAdmin && (
                        <>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => setDishModal({ open: true, dish })}
                          >
                            <Pencil size={14} />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => setSeasonModal({ open: true, dish })}
                          >
                            <Sparkles size={14} />
                            <span>Season</span>
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => handleArchiveRestore(dish)}
                          >
                            {dish.isArchived ? <RotateCcw size={14} /> : <Archive size={14} />}
                            <span>{dish.isArchived ? 'Restore' : 'Archive'}</span>
                          </button>
                        </>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      <Modal
        open={dishModal.open}
        onClose={() => setDishModal({ open: false, dish: null })}
        title={dishModal.dish ? `Edit ${dishModal.dish.name}` : 'Add Dish'}
      >
        <DishForm
          dish={dishModal.dish}
          chefs={chefs}
          onCancel={() => setDishModal({ open: false, dish: null })}
          onSaved={async () => {
            setDishModal({ open: false, dish: null });
            await reload();
          }}
        />
      </Modal>

      <Modal
        open={seasonModal.open}
        onClose={() => setSeasonModal({ open: false, dish: null })}
        title={seasonModal.dish ? `Season Pricing · ${seasonModal.dish.name}` : 'Season Pricing'}
      >
        {seasonModal.dish && (
          <SeasonForm
            dish={seasonModal.dish}
            onCancel={() => setSeasonModal({ open: false, dish: null })}
            onSaved={async () => {
              setSeasonModal({ open: false, dish: null });
              await reload();
            }}
          />
        )}
      </Modal>
    </div>
  );
}

function DishForm({ dish, chefs, onSaved, onCancel }) {
  const [name, setName] = useState(dish?.name || '');
  const [category, setCategory] = useState(dish?.category || 'food');
  const [subCategory, setSubCategory] = useState(dish?.subCategory || '');
  const [basePrice, setBasePrice] = useState(dish?.basePrice ?? '');
  const [prepTimeMins, setPrepTimeMins] = useState(dish?.prepTimeMins ?? 15);
  const [preparedBy, setPreparedBy] = useState(dish?.preparedBy?._id || dish?.preparedBy || '');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        name: name.trim(),
        category,
        subCategory: subCategory.trim(),
        basePrice: Number(basePrice),
        prepTimeMins: Number(prepTimeMins) || 0,
        preparedBy: preparedBy || null,
      };
      if (dish) {
        await api.put(`/menu/${dish._id}`, payload);
        toast.success(`Updated ${payload.name}`);
      } else {
        await api.post('/menu', payload);
        toast.success(`Created ${payload.name}`);
      }
      await onSaved();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="table-form" onSubmit={handleSubmit}>
      <label className="field">
        <span>Dish Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} required disabled={submitting} />
      </label>

      <div className="discount-grid">
        <label className="field">
          <span>Category</span>
          <select value={category} onChange={(e) => setCategory(e.target.value)} disabled={submitting}>
            <option value="food">food</option>
            <option value="beverage">beverage</option>
          </select>
        </label>

        <label className="field">
          <span>Sub-category</span>
          <input
            value={subCategory}
            onChange={(e) => setSubCategory(e.target.value)}
            placeholder="Mains, Starters..."
            disabled={submitting}
          />
        </label>
      </div>

      <div className="discount-grid">
        <label className="field">
          <span>Base Price (₹)</span>
          <input
            type="number"
            min={0}
            step="0.01"
            value={basePrice}
            onChange={(e) => setBasePrice(e.target.value)}
            required
            disabled={submitting}
          />
        </label>

        <label className="field">
          <span>Prep Time (mins)</span>
          <input
            type="number"
            min={0}
            value={prepTimeMins}
            onChange={(e) => setPrepTimeMins(e.target.value)}
            disabled={submitting}
          />
        </label>
      </div>

      <label className="field">
        <span>Prepared By (Chef)</span>
        <select value={preparedBy} onChange={(e) => setPreparedBy(e.target.value)} disabled={submitting}>
          <option value="">Unassigned</option>
          {chefs.map((c) => (
            <option key={c._id} value={c._id}>
              {c.name} {c.specialty ? `(${c.specialty})` : ''}
            </option>
          ))}
        </select>
      </label>

      <div className="panel-actions">
        <button type="button" className="btn btn-outline" onClick={onCancel} disabled={submitting}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? 'Saving...' : dish ? 'Save Dish' : 'Add Dish'}
        </button>
      </div>
    </form>
  );
}

function SeasonForm({ dish, onSaved, onCancel }) {
  const [mode, setMode] = useState('percent');
  const [discountPercent, setDiscountPercent] = useState(15);
  const [seasonalPrice, setSeasonalPrice] = useState(dish.seasonalPrice ?? '');
  const [seasonStart, setSeasonStart] = useState(
    dish.seasonStart ? dateKey(dish.seasonStart) : dateKey(new Date())
  );
  const [seasonEnd, setSeasonEnd] = useState(
    dish.seasonEnd ? dateKey(dish.seasonEnd) : dateKey(new Date(Date.now() + 14 * 86400000))
  );
  const [submitting, setSubmitting] = useState(false);

  const previewPrice =
    mode === 'percent'
      ? Math.round(dish.basePrice * (1 - (Number(discountPercent) || 0) / 100) * 100) / 100
      : Number(seasonalPrice) || 0;

  async function handleSave(e) {
    e.preventDefault();
    if (previewPrice >= dish.basePrice || previewPrice <= 0) {
      toast.error('Seasonal price must be lower than base price');
      return;
    }
    if (seasonEnd < seasonStart) {
      toast.error('Season end date cannot be before start date');
      return;
    }

    setSubmitting(true);
    try {
      const payload = { seasonStart, seasonEnd };
      if (mode === 'percent') payload.discountPercent = Number(discountPercent);
      else payload.seasonalPrice = Number(seasonalPrice);

      await api.put(`/menu/${dish._id}/season`, payload);
      toast.success(`Updated seasonal pricing for ${dish.name}`);
      await onSaved();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleClear() {
    setSubmitting(true);
    try {
      await api.delete(`/menu/${dish._id}/season`);
      toast.success(`Cleared seasonal pricing for ${dish.name}`);
      await onSaved();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="table-form" onSubmit={handleSave}>
      <div className="panel-summary">
        <span>Base Price: {money(dish.basePrice)}</span>
        <strong className="dish-price">Preview: {money(previewPrice)}</strong>
      </div>

      <div className="discount-grid">
        <label className="field">
          <span>Pricing Mode</span>
          <select value={mode} onChange={(e) => setMode(e.target.value)} disabled={submitting}>
            <option value="percent">Discount % (1–99)</option>
            <option value="fixed">Fixed Price (₹)</option>
          </select>
        </label>

        {mode === 'percent' ? (
          <label className="field">
            <span>Discount %</span>
            <input
              type="number"
              min={1}
              max={99}
              value={discountPercent}
              onChange={(e) => setDiscountPercent(e.target.value)}
              required
              disabled={submitting}
            />
          </label>
        ) : (
          <label className="field">
            <span>Seasonal Price (₹)</span>
            <input
              type="number"
              min={0.01}
              step="0.01"
              value={seasonalPrice}
              onChange={(e) => setSeasonalPrice(e.target.value)}
              required
              disabled={submitting}
            />
          </label>
        )}
      </div>

      <div className="discount-grid">
        <label className="field">
          <span>Season Start</span>
          <input
            type="date"
            value={seasonStart}
            onChange={(e) => setSeasonStart(e.target.value)}
            required
            disabled={submitting}
          />
        </label>

        <label className="field">
          <span>Season End</span>
          <input
            type="date"
            value={seasonEnd}
            onChange={(e) => setSeasonEnd(e.target.value)}
            required
            disabled={submitting}
          />
        </label>
      </div>

      <div className="panel-actions">
        {dish.isSeasonal && (
          <button type="button" className="btn btn-danger" onClick={handleClear} disabled={submitting}>
            Remove Season
          </button>
        )}
        <button type="button" className="btn btn-outline" onClick={onCancel} disabled={submitting}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? 'Saving...' : 'Save Season'}
        </button>
      </div>
    </form>
  );
}
