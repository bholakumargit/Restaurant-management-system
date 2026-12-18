import {
  AlertCircle,
  Bookmark,
  CheckCircle2,
  ExternalLink,
  Minus,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';
import api, { errorMessage } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { money } from '../utils/format.js';
import { clock, duration, minutesSince } from '../utils/time.js';

const ORDER_VIEW_ROLES = new Set(['admin', 'manager', 'waiter', 'cashier']);
const SEAT_ROLES = new Set(['admin', 'manager', 'waiter']);
const CLEAN_ROLES = new Set(['admin', 'manager', 'cleaner']);
const TABLE_STATUSES = ['available', 'occupied', 'dirty', 'cleaning', 'reserved'];

export default function TablePanel({ table, onClose, onReload, onEdit }) {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [partySize, setPartySize] = useState(1);
  const [busy, setBusy] = useState(false);
  const [orderInfo, setOrderInfo] = useState(null);
  const [orderLoading, setOrderLoading] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [forceStatusValue, setForceStatusValue] = useState(table.status);

  const isAdmin = user?.role === 'admin';
  const isManagerOrAdmin = user?.role === 'admin' || user?.role === 'manager';
  const canSeat = SEAT_ROLES.has(user?.role);
  const canClean = CLEAN_ROLES.has(user?.role);
  const canViewOrder = ORDER_VIEW_ROLES.has(user?.role);

  useEffect(() => {
    setPartySize((prev) => Math.min(table.capacity, Math.max(1, prev)));
    setForceStatusValue(table.status);
  }, [table]);

  useEffect(() => {
    if (table.status !== 'occupied' || !canViewOrder) {
      setOrderInfo(null);
      setOrderError('');
      return;
    }

    let cancelled = false;
    setOrderLoading(true);
    setOrderError('');

    api
      .get(`/orders/table/${table._id}`)
      .then((res) => {
        if (!cancelled) {
          setOrderInfo(res.data?.order || null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setOrderError(errorMessage(err));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setOrderLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [table._id, table.status, canViewOrder]);

  async function runAction(requestFn, successMsg, closeAfter = true) {
    setBusy(true);
    try {
      await requestFn();
      if (successMsg) toast.success(successMsg);
      await onReload();
      if (closeAfter) onClose();
    } catch (err) {
      toast.error(errorMessage(err));
      await onReload();
    } finally {
      setBusy(false);
    }
  }

  const cleanerId = table.cleanedBy?._id || table.cleanedBy;
  const canMarkClean =
    canClean &&
    (isManagerOrAdmin || !cleanerId || String(cleanerId) === String(user?.id || user?._id));

  const activeItemsCount = orderInfo
    ? orderInfo.items.filter((i) => i.status !== 'cancelled').reduce((s, i) => s + i.quantity, 0)
    : 0;

  return (
    <div className="table-panel">
      <div className="panel-summary">
        <div>
          <span className="muted">Zone: {table.zone}</span>
          <div className="panel-cap">Capacity: {table.capacity} seats</div>
        </div>
        <span className={`status-badge status-${table.status}`}>{table.status}</span>
      </div>

      {table.status === 'available' && canSeat && (
        <div className="panel-block">
          <div className="stepper-row">
            <span>Guests</span>
            <div className="stepper">
              <button
                type="button"
                className="icon-btn"
                aria-label="Decrease guests"
                disabled={busy || partySize <= 1}
                onClick={() => setPartySize((p) => Math.max(1, p - 1))}
              >
                <Minus size={16} />
              </button>
              <strong className="stepper-value">{partySize}</strong>
              <button
                type="button"
                className="icon-btn"
                aria-label="Increase guests"
                disabled={busy || partySize >= table.capacity}
                onClick={() => setPartySize((p) => Math.min(table.capacity, p + 1))}
              >
                <Plus size={16} />
              </button>
            </div>
          </div>

          <div className="panel-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() =>
                runAction(
                  () => api.post(`/tables/${table._id}/seat`, { partySize }),
                  `Seated ${partySize} at ${table.tableNumber}`
                )
              }
            >
              <UserPlus size={16} />
              <span>Seat Guests</span>
            </button>
            <button
              type="button"
              className="btn btn-outline"
              disabled={busy}
              onClick={() =>
                runAction(
                  () => api.post(`/tables/${table._id}/reserve`),
                  `Reserved ${table.tableNumber}`
                )
              }
            >
              <Bookmark size={16} />
              <span>Reserve</span>
            </button>
          </div>
        </div>
      )}

      {table.status === 'reserved' && canSeat && (
        <div className="panel-block">
          <div className="stepper-row">
            <span>Guests</span>
            <div className="stepper">
              <button
                type="button"
                className="icon-btn"
                aria-label="Decrease guests"
                disabled={busy || partySize <= 1}
                onClick={() => setPartySize((p) => Math.max(1, p - 1))}
              >
                <Minus size={16} />
              </button>
              <strong className="stepper-value">{partySize}</strong>
              <button
                type="button"
                className="icon-btn"
                aria-label="Increase guests"
                disabled={busy || partySize >= table.capacity}
                onClick={() => setPartySize((p) => Math.min(table.capacity, p + 1))}
              >
                <Plus size={16} />
              </button>
            </div>
          </div>

          <div className="panel-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() =>
                runAction(
                  () => api.post(`/tables/${table._id}/seat`, { partySize }),
                  `Seated ${partySize} at ${table.tableNumber}`
                )
              }
            >
              <UserPlus size={16} />
              <span>Seat Reservation</span>
            </button>
            <button
              type="button"
              className="btn btn-outline"
              disabled={busy}
              onClick={() =>
                runAction(
                  () => api.post(`/tables/${table._id}/cancel-reserve`),
                  `Reservation cancelled for ${table.tableNumber}`
                )
              }
            >
              <XCircle size={16} />
              <span>Cancel Reservation</span>
            </button>
          </div>
        </div>
      )}

      {table.status === 'occupied' && (
        <div className="panel-block">
          {!canViewOrder ? (
            <p className="muted">
              Table is currently occupied
              {table.assignedWaiter?.name ? ` (Waiter: ${table.assignedWaiter.name})` : ''}.
            </p>
          ) : orderLoading ? (
            <p className="muted">Loading active order...</p>
          ) : orderError ? (
            <div className="alert-banner alert-error">
              <AlertCircle size={16} />
              <span>{orderError}</span>
            </div>
          ) : orderInfo ? (
            <>
              <div className="order-summary-grid">
                <div>
                  <span className="muted">Waiter</span>
                  <strong>{orderInfo.waiter?.name || table.assignedWaiter?.name || '—'}</strong>
                </div>
                <div>
                  <span className="muted">Guests</span>
                  <strong>{orderInfo.partySize}</strong>
                </div>
                <div>
                  <span className="muted">Seated</span>
                  <strong>
                    {clock(orderInfo.seatedAt)} ({duration(minutesSince(orderInfo.seatedAt))})
                  </strong>
                </div>
                <div>
                  <span className="muted">Items</span>
                  <strong>{activeItemsCount}</strong>
                </div>
                <div>
                  <span className="muted">Running Total</span>
                  <strong>{money(orderInfo.runningTotal)}</strong>
                </div>
              </div>

              <button
                type="button"
                className="btn btn-primary full-width"
                onClick={() => {
                  onClose();
                  navigate(`/orders/${orderInfo._id}`);
                }}
              >
                <ExternalLink size={16} />
                <span>Open Order</span>
              </button>
            </>
          ) : null}
        </div>
      )}

      {table.status === 'dirty' && canClean && (
        <div className="panel-block">
          <p className="muted">
            Waiting for cleaning for {duration(minutesSince(table.statusChangedAt || table.updatedAt))}.
          </p>
          <button
            type="button"
            className="btn btn-primary full-width"
            disabled={busy}
            onClick={() =>
              runAction(
                () => api.post(`/tables/${table._id}/start-cleaning`),
                `Started cleaning ${table.tableNumber}`
              )
            }
          >
            <Sparkles size={16} />
            <span>Start Cleaning</span>
          </button>
        </div>
      )}

      {table.status === 'cleaning' && (
        <div className="panel-block">
          <p className="muted">
            Being cleaned by <strong>{table.cleanedBy?.name || 'Staff'}</strong> for{' '}
            {duration(minutesSince(table.statusChangedAt || table.updatedAt))}.
          </p>
          {canClean && (
            <button
              type="button"
              className="btn btn-primary full-width"
              disabled={busy || !canMarkClean}
              onClick={() =>
                runAction(
                  () => api.post(`/tables/${table._id}/mark-clean`),
                  `${table.tableNumber} marked available`
                )
              }
            >
              <CheckCircle2 size={16} />
              <span>{canMarkClean ? 'Mark Clean' : 'Assigned to another cleaner'}</span>
            </button>
          )}
        </div>
      )}

      {isManagerOrAdmin && (
        <div className="manage-section">
          <h4>Manage Table</h4>

          <div className="manage-row">
            <select
              value={forceStatusValue}
              disabled={busy || table.status === 'occupied'}
              onChange={(e) => setForceStatusValue(e.target.value)}
              aria-label="Force table status"
            >
              {TABLE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-outline"
              disabled={busy || table.status === 'occupied' || forceStatusValue === table.status}
              onClick={() =>
                runAction(
                  () => api.patch(`/tables/${table._id}/status`, { status: forceStatusValue }),
                  `${table.tableNumber} status set to ${forceStatusValue}`
                )
              }
            >
              Force Status
            </button>
          </div>
          {table.status === 'occupied' && (
            <p className="muted">Force status disabled while an order is open.</p>
          )}

          <div className="panel-actions">
            <button
              type="button"
              className="btn btn-outline"
              disabled={busy}
              onClick={() => onEdit(table)}
            >
              <Pencil size={16} />
              <span>Edit Table</span>
            </button>

            {isAdmin && (
              <button
                type="button"
                className="btn btn-danger"
                disabled={busy || table.status === 'occupied'}
                onClick={() =>
                  runAction(
                    () => api.delete(`/tables/${table._id}`),
                    `Deleted ${table.tableNumber}`
                  )
                }
              >
                <Trash2 size={16} />
                <span>Delete</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
