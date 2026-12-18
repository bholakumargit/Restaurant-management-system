import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Minus,
  Plus,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api, { errorMessage } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import useNow from '../hooks/useNow.js';
import usePolling from '../hooks/usePolling.js';
import { money } from '../utils/format.js';
import { clock, duration, minutesSince } from '../utils/time.js';

export default function OrderDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const nowMs = useNow(30000);

  const fetchOrder = useCallback(async () => {
    const res = await api.get(`/orders/${id}`);
    return res.data?.order || null;
  }, [id]);

  const { data: order, error, loading, reload } = usePolling(fetchOrder, 5, [id]);

  const [menuGroups, setMenuGroups] = useState({});
  const [menuLoading, setMenuLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [seasonalOnly, setSeasonalOnly] = useState(false);

  const [draft, setDraft] = useState([]);
  const [sending, setSending] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [mobileTab, setMobileTab] = useState('order');

  const loadMenu = useCallback(async () => {
    try {
      const res = await api.get('/menu/grouped');
      setMenuGroups(res.data?.groups || {});
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setMenuLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMenu();
  }, [loadMenu]);

  const isManagerOrAdmin = user?.role === 'admin' || user?.role === 'manager';
  const canEditOrder =
    isManagerOrAdmin || user?.role === 'waiter';
  const canPrepareBill =
    isManagerOrAdmin || user?.role === 'cashier';

  const isOpen = order?.status === 'open';

  const filteredMenuGroups = useMemo(() => {
    const term = search.trim().toLowerCase();
    const out = [];

    for (const [subCategory, items] of Object.entries(menuGroups)) {
      const matches = items.filter((item) => {
        if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
        if (seasonalOnly && !item.isInSeason) return false;
        if (term) {
          const hay = `${item.name} ${item.subCategory || ''}`.toLowerCase();
          if (!hay.includes(term)) return false;
        }
        return true;
      });
      if (matches.length > 0) {
        out.push([subCategory, matches]);
      }
    }
    return out;
  }, [menuGroups, search, categoryFilter, seasonalOnly]);

  function addToDraft(dish) {
    setDraft((prev) => {
      const existing = prev.find((d) => d.menuItem === dish._id);
      if (existing) {
        return prev.map((d) =>
          d.menuItem === dish._id ? { ...d, quantity: d.quantity + 1 } : d
        );
      }
      return [
        ...prev,
        {
          menuItem: dish._id,
          name: dish.name,
          price: dish.currentPrice,
          quantity: 1,
          note: '',
        },
      ];
    });
  }

  function updateDraftQty(menuItemId, delta) {
    setDraft((prev) =>
      prev
        .map((d) =>
          d.menuItem === menuItemId ? { ...d, quantity: d.quantity + delta } : d
        )
        .filter((d) => d.quantity > 0)
    );
  }

  function updateDraftNote(menuItemId, note) {
    setDraft((prev) =>
      prev.map((d) => (d.menuItem === menuItemId ? { ...d, note } : d))
    );
  }

  async function handleSendToKitchen() {
    if (draft.length === 0) return;
    setSending(true);
    try {
      await api.post(`/orders/${id}/items`, {
        items: draft.map((d) => ({
          menuItem: d.menuItem,
          quantity: d.quantity,
          note: d.note.trim(),
        })),
      });
      toast.success('Sent items to kitchen');
      setDraft([]);
      await reload();
    } catch (err) {
      toast.error(errorMessage(err));
      await loadMenu();
    } finally {
      setSending(false);
    }
  }

  async function handleMarkServed(itemId) {
    setBusyAction(true);
    try {
      await api.patch(`/orders/${id}/items/${itemId}/status`, { status: 'served' });
      toast.success('Marked as served');
      await reload();
    } catch (err) {
      toast.error(errorMessage(err));
      await reload();
    } finally {
      setBusyAction(false);
    }
  }

  async function handleRemovePending(itemId) {
    setBusyAction(true);
    try {
      await api.delete(`/orders/${id}/items/${itemId}`, {
        data: { voidReason: 'Removed before preparation' },
      });
      toast.success('Item removed');
      await reload();
    } catch (err) {
      toast.error(errorMessage(err));
      await reload();
    } finally {
      setBusyAction(false);
    }
  }

  async function handleManagerCancelItem(item) {
    const reason = window.prompt(`Reason for cancelling "${item.name}":`, 'Guest cancelled');
    if (reason === null) return;
    const trimmed = reason.trim();
    if (!trimmed) {
      toast.error('Cancel reason is required');
      return;
    }

    setBusyAction(true);
    try {
      await api.delete(`/orders/${id}/items/${item._id}`, {
        data: { voidReason: trimmed },
      });
      toast.success(`Cancelled ${item.name}`);
      await reload();
    } catch (err) {
      toast.error(errorMessage(err));
      await reload();
    } finally {
      setBusyAction(false);
    }
  }

  async function handleCancelOrder() {
    const reason = window.prompt('Reason for cancelling this order:', 'Guest left');
    if (reason === null) return;
    const trimmed = reason.trim();
    if (!trimmed) {
      toast.error('Cancel reason is required');
      return;
    }

    setBusyAction(true);
    try {
      await api.patch(`/orders/${id}/cancel`, { cancelReason: trimmed });
      toast.success('Order cancelled');
      await reload();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusyAction(false);
    }
  }

  async function handleReopenOrder() {
    setBusyAction(true);
    try {
      const billsRes = await api.get('/bills?paymentStatus=pending&limit=100');
      const pendingBill = (billsRes.data?.bills || []).find(
        (b) => String(b.order?._id || b.order) === String(order._id)
      );
      if (!pendingBill) {
        toast.error('No pending bill found to reopen');
        return;
      }
      await api.post(`/bills/${pendingBill._id}/reopen`);
      toast.success('Order reopened for editing');
      await reload();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusyAction(false);
    }
  }

  const draftTotal = draft.reduce((sum, d) => sum + d.price * d.quantity, 0);

  if (loading && !order) {
    return (
      <div className="panel">
        <p className="muted">Loading order details...</p>
      </div>
    );
  }

  if (!order && error) {
    return (
      <div className="panel">
        <div className="alert-banner alert-error">
          <AlertTriangle size={18} />
          <span>{error}</span>
        </div>
        <Link to="/orders" className="btn btn-outline">
          <ArrowLeft size={16} />
          <span>Back to Orders</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="order-detail-page">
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

      <div className="order-header panel">
        <div className="order-header-left">
          <Link to="/orders" className="icon-btn" aria-label="Back to orders">
            <ArrowLeft size={18} />
          </Link>
          <div>
            <div className="order-header-title">
              <h2>Table {order.table?.tableNumber || '—'}</h2>
              <span className={`order-status-pill status-${order.status}`}>{order.status}</span>
            </div>
            <p className="muted">
              {order.table?.zone || 'Main Hall'} · {order.partySize} guests · Waiter:{' '}
              {order.waiter?.name || '—'} · Seated {clock(order.seatedAt)} (
              {duration(minutesSince(order.seatedAt, order.settledAt || nowMs))})
            </p>
          </div>
        </div>

        <div className="header-actions">
          {canPrepareBill && (order.status === 'open' || order.status === 'billed') && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => navigate(`/billing?order=${order._id}`)}
            >
              <Receipt size={16} />
              <span>{order.status === 'billed' ? 'View Bill' : 'Prepare Bill'}</span>
            </button>
          )}
          {isManagerOrAdmin && order.status === 'billed' && (
            <button
              type="button"
              className="btn btn-outline"
              disabled={busyAction}
              onClick={handleReopenOrder}
            >
              <RotateCcw size={16} />
              <span>Reopen</span>
            </button>
          )}
          {canEditOrder && (order.status === 'open' || (order.status === 'billed' && isManagerOrAdmin)) && (
            <button
              type="button"
              className="btn btn-danger"
              disabled={busyAction}
              onClick={handleCancelOrder}
            >
              <XCircle size={16} />
              <span>Cancel Order</span>
            </button>
          )}
        </div>
      </div>

      {order.status === 'billed' && (
        <div className="alert-banner alert-warn">
          <span>This order has been billed and is awaiting payment. Reopen to add or edit items.</span>
        </div>
      )}
      {order.status === 'settled' && (
        <div className="alert-banner alert-success">
          <span>Order settled at {clock(order.settledAt)}.</span>
        </div>
      )}
      {order.status === 'cancelled' && (
        <div className="alert-banner alert-error">
          <span>
            Order cancelled{order.cancelReason ? `: ${order.cancelReason}` : '.'}
          </span>
        </div>
      )}

      {isOpen && canEditOrder && (
        <div className="mobile-tab-bar">
          <button
            type="button"
            className={`zone-tab ${mobileTab === 'order' ? 'active' : ''}`}
            onClick={() => setMobileTab('order')}
          >
            Order ({order.items?.length || 0})
          </button>
          <button
            type="button"
            className={`zone-tab ${mobileTab === 'menu' ? 'active' : ''}`}
            onClick={() => setMobileTab('menu')}
          >
            Menu Picker {draft.length > 0 ? `(${draft.length})` : ''}
          </button>
        </div>
      )}

      <div className={`order-workspace ${isOpen && canEditOrder ? 'has-picker' : ''}`}>
        {isOpen && canEditOrder && (
          <section className={`panel menu-picker ${mobileTab === 'menu' ? 'mobile-show' : 'mobile-hide'}`}>
            <div className="menu-picker-controls">
              <div className="search-input-wrap">
                <Search size={16} />
                <input
                  type="search"
                  placeholder="Search dishes..."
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
                <button
                  type="button"
                  className={`filter-chip ${seasonalOnly ? 'active' : ''}`}
                  onClick={() => setSeasonalOnly((s) => !s)}
                >
                  <Sparkles size={14} />
                  <span>Seasonal</span>
                </button>
              </div>
            </div>

            {menuLoading ? (
              <p className="muted">Loading menu...</p>
            ) : filteredMenuGroups.length === 0 ? (
              <p className="muted">No available dishes match your filters.</p>
            ) : (
              <div className="menu-groups">
                {filteredMenuGroups.map(([subCat, dishes]) => (
                  <div key={subCat} className="menu-group">
                    <h4>{subCat}</h4>
                    <div className="menu-grid">
                      {dishes.map((dish) => (
                        <button
                          key={dish._id}
                          type="button"
                          className="menu-dish-btn"
                          onClick={() => addToDraft(dish)}
                        >
                          <div className="dish-top">
                            <strong>{dish.name}</strong>
                            <span className="dish-price-wrap">
                              {dish.isInSeason && (
                                <s className="dish-base-price">{money(dish.basePrice)}</s>
                              )}
                              <span className="dish-price">{money(dish.currentPrice)}</span>
                            </span>
                          </div>
                          {dish.isInSeason && dish.seasonEnd && (
                            <span className="dish-season-note">
                              <Sparkles size={12} />
                              <span>
                                Seasonal until{' '}
                                {new Date(dish.seasonEnd).toLocaleDateString('en-IN', {
                                  day: 'numeric',
                                  month: 'short',
                                })}
                              </span>
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        <section className={`order-items-column ${mobileTab === 'order' ? 'mobile-show' : 'mobile-hide'}`}>
          {isOpen && canEditOrder && draft.length > 0 && (
            <div className="panel draft-panel">
              <div className="section-header">
                <h3>New Items Draft</h3>
                <strong>{money(draftTotal)}</strong>
              </div>

              <div className="draft-list">
                {draft.map((d) => (
                  <div key={d.menuItem} className="draft-row">
                    <div className="draft-row-top">
                      <div>
                        <strong>{d.name}</strong>
                        <span className="muted"> · {money(d.price)}</span>
                      </div>
                      <div className="stepper">
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Decrease ${d.name}`}
                          onClick={() => updateDraftQty(d.menuItem, -1)}
                        >
                          <Minus size={14} />
                        </button>
                        <strong className="stepper-value">{d.quantity}</strong>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Increase ${d.name}`}
                          onClick={() => updateDraftQty(d.menuItem, 1)}
                        >
                          <Plus size={14} />
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      className="draft-note-input"
                      placeholder="Kitchen note (e.g. less spicy, no onion)"
                      value={d.note}
                      onChange={(e) => updateDraftNote(d.menuItem, e.target.value)}
                    />
                  </div>
                ))}
              </div>

              <button
                type="button"
                className="btn btn-primary full-width"
                disabled={sending}
                onClick={handleSendToKitchen}
              >
                <Send size={16} />
                <span>{sending ? 'Sending...' : 'Send to Kitchen'}</span>
              </button>
            </div>
          )}

          <div className="panel">
            <div className="section-header">
              <h3>Order Items</h3>
              <strong>Running Total: {money(order.runningTotal)}</strong>
            </div>

            {(!order.items || order.items.length === 0) ? (
              <p className="muted">No items added to this order yet.</p>
            ) : (
              <div className="order-items-list">
                {order.items.map((item) => (
                  <div
                    key={item._id}
                    className={`order-item-row ${item.status === 'cancelled' ? 'is-cancelled' : ''}`}
                  >
                    <div className="order-item-info">
                      <div className="order-item-head">
                        <strong>
                          {item.quantity}× {item.name}
                        </strong>
                        <span className={`item-status-chip status-${item.status}`}>
                          {item.status}
                        </span>
                      </div>
                      <div className="order-item-meta">
                        <span>{money(item.price * item.quantity)}</span>
                        {item.chef?.name && <span>· Chef: {item.chef.name}</span>}
                        {item.note && <span className="note-pill">Note: {item.note}</span>}
                        {item.voidReason && (
                          <span className="muted">· Voided: {item.voidReason}</span>
                        )}
                      </div>
                    </div>

                    {isOpen && (
                      <div className="order-item-actions">
                        {item.status === 'ready' && canEditOrder && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={busyAction}
                            onClick={() => handleMarkServed(item._id)}
                          >
                            <CheckCircle2 size={15} />
                            <span>Served</span>
                          </button>
                        )}
                        {item.status === 'pending' && canEditOrder && (
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            disabled={busyAction}
                            onClick={() => handleRemovePending(item._id)}
                          >
                            <Trash2 size={15} />
                            <span>Remove</span>
                          </button>
                        )}
                        {isManagerOrAdmin &&
                          item.status !== 'pending' &&
                          item.status !== 'cancelled' && (
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              disabled={busyAction}
                              onClick={() => handleManagerCancelItem(item)}
                            >
                              <XCircle size={15} />
                              <span>Cancel Item</span>
                            </button>
                          )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
