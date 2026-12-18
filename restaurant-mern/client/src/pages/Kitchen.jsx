import { AlertTriangle, CheckCircle2, ChefHat, Clock, Flame, Play, RefreshCw } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import api, { errorMessage } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import useNow from '../hooks/useNow.js';
import usePolling from '../hooks/usePolling.js';
import { duration, minutesSince } from '../utils/time.js';

export default function Kitchen() {
  const { user } = useAuth();
  const nowMs = useNow(30000);
  const [onlyMine, setOnlyMine] = useState(false);
  const [busyKey, setBusyKey] = useState('');

  const isManagerOrAdmin = user?.role === 'admin' || user?.role === 'manager';
  const canCook = isManagerOrAdmin || user?.role === 'chef';
  const canServe = isManagerOrAdmin || user?.role === 'waiter';
  const currentUserId = String(user?.id || user?._id || '');

  const fetchKitchen = useCallback(async () => {
    const [boardRes, workloadRes] = await Promise.all([
      api.get('/orders/kitchen'),
      isManagerOrAdmin ? api.get('/staff/workload') : Promise.resolve(null),
    ]);

    return {
      cooking: boardRes.data?.cooking || [],
      ready: boardRes.data?.ready || [],
      chefs: workloadRes?.data?.byRole?.chef || [],
    };
  }, [isManagerOrAdmin]);

  const { data, error, loading, updatedAt, reload } = usePolling(fetchKitchen, 5, [
    isManagerOrAdmin,
  ]);

  const chefs = data?.chefs || [];

  const filterTicket = useCallback(
    (ticket) => {
      if (!onlyMine) return true;
      if (user?.role === 'waiter') {
        return ticket.waiterId === currentUserId;
      }
      if (user?.role === 'chef') {
        return !ticket.chefId || ticket.chefId === currentUserId;
      }
      return true;
    },
    [onlyMine, user?.role, currentUserId]
  );

  const newTickets = useMemo(
    () => (data?.cooking || []).filter((t) => t.status === 'pending' && filterTicket(t)),
    [data, filterTicket]
  );
  const cookingTickets = useMemo(
    () => (data?.cooking || []).filter((t) => t.status === 'preparing' && filterTicket(t)),
    [data, filterTicket]
  );
  const readyTickets = useMemo(
    () => (data?.ready || []).filter((t) => filterTicket(t)),
    [data, filterTicket]
  );

  async function handleStatusChange(ticket, status) {
    const key = `${ticket.itemId}:${status}`;
    setBusyKey(key);
    try {
      await api.patch(`/orders/${ticket.orderId}/items/${ticket.itemId}/status`, { status });
      toast.success(`${ticket.name} → ${status}`);
      await reload();
    } catch (err) {
      toast.error(errorMessage(err));
      await reload();
    } finally {
      setBusyKey('');
    }
  }

  async function handleAssignChef(ticket, chefId) {
    const key = `${ticket.itemId}:assign`;
    setBusyKey(key);
    try {
      const payload = chefId === 'least-busy' ? {} : { chefId };
      await api.patch(`/orders/${ticket.orderId}/items/${ticket.itemId}/assign`, payload);
      toast.success('Chef assigned');
      await reload();
    } catch (err) {
      toast.error(errorMessage(err));
      await reload();
    } finally {
      setBusyKey('');
    }
  }

  function renderTicket(ticket, kind) {
    const refTime =
      kind === 'ready' ? ticket.readyAt || ticket.addedAt : ticket.startedAt || ticket.addedAt;
    const waitMins = minutesSince(refTime, nowMs);

    const urgencyClass =
      kind === 'ready'
        ? waitMins >= 10
          ? 'urgent-red'
          : waitMins >= 5
            ? 'urgent-amber'
            : ''
        : waitMins >= 25
          ? 'urgent-red'
          : waitMins >= 15
            ? 'urgent-amber'
            : '';

    return (
      <article key={ticket.itemId} className={`kitchen-ticket ${urgencyClass}`}>
        <div className="ticket-head">
          <div>
            <strong>
              Table {ticket.tableNumber} · {ticket.zone}
            </strong>
            <div className="muted">Waiter: {ticket.waiter || '—'}</div>
          </div>
          <span className={`wait-badge ${urgencyClass}`}>
            <Clock size={14} />
            <span>{duration(waitMins)}</span>
          </span>
        </div>

        <div className="ticket-dish">
          <strong>
            {ticket.quantity}× {ticket.name}
          </strong>
          {ticket.chefName && (
            <span className="chef-tag">
              <ChefHat size={13} />
              <span>{ticket.chefName}</span>
            </span>
          )}
        </div>

        {ticket.note && <div className="ticket-note">Note: {ticket.note}</div>}

        {isManagerOrAdmin && ticket.status === 'pending' && (
          <div className="ticket-assign">
            <select
              aria-label={`Assign chef for ${ticket.name}`}
              value={ticket.chefId || ''}
              disabled={busyKey === `${ticket.itemId}:assign`}
              onChange={(e) => {
                if (e.target.value) {
                  handleAssignChef(ticket, e.target.value);
                }
              }}
            >
              <option value="">Assign chef...</option>
              <option value="least-busy">Least busy on-duty chef</option>
              {chefs.map((c) => (
                <option key={c.staffId} value={c.staffId}>
                  {c.name} ({c.load} active)
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="ticket-actions">
          {ticket.status === 'pending' && canCook && (
            <button
              type="button"
              className="btn btn-primary btn-sm full-width"
              disabled={busyKey === `${ticket.itemId}:preparing`}
              onClick={() => handleStatusChange(ticket, 'preparing')}
            >
              <Play size={14} />
              <span>Start</span>
            </button>
          )}
          {ticket.status === 'preparing' && canCook && (
            <button
              type="button"
              className="btn btn-primary btn-sm full-width"
              disabled={busyKey === `${ticket.itemId}:ready`}
              onClick={() => handleStatusChange(ticket, 'ready')}
            >
              <Flame size={14} />
              <span>Ready</span>
            </button>
          )}
          {ticket.status === 'ready' && canServe && (
            <button
              type="button"
              className="btn btn-primary btn-sm full-width"
              disabled={busyKey === `${ticket.itemId}:served`}
              onClick={() => handleStatusChange(ticket, 'served')}
            >
              <CheckCircle2 size={14} />
              <span>Served</span>
            </button>
          )}
        </div>
      </article>
    );
  }

  return (
    <div className="kitchen-page">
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

      <div className="section-header">
        <div>
          <h2>Kitchen Display</h2>
          <p className="muted">
            Auto-refreshes every 5s
            {updatedAt ? ` · Updated ${updatedAt.toLocaleTimeString()}` : ''}
          </p>
        </div>

        <div className="header-actions">
          {(user?.role === 'waiter' || user?.role === 'chef') && (
            <button
              type="button"
              className={`filter-chip ${onlyMine ? 'active' : ''}`}
              onClick={() => setOnlyMine((v) => !v)}
            >
              {user.role === 'waiter' ? 'My tables' : 'Mine & unassigned'}
            </button>
          )}
          <button type="button" className="btn btn-outline" onClick={reload}>
            <RefreshCw size={16} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {isManagerOrAdmin && (
        <section className="panel chef-load-bar">
          {chefs.length === 0 ? (
            <div className="alert-banner alert-warn" style={{ marginBottom: 0 }}>
              <AlertTriangle size={18} />
              <span>No chef is currently checked in on shift.</span>
            </div>
          ) : (
            <div className="chip-row">
              {chefs.map((c) => (
                <span key={c.staffId} className="status-chip">
                  <ChefHat size={14} />
                  <span>{c.name}</span>
                  <strong>{c.load} active</strong>
                </span>
              ))}
            </div>
          )}
        </section>
      )}

      {loading && !data ? (
        <div className="panel">
          <p className="muted">Loading kitchen queue...</p>
        </div>
      ) : (
        <div className="kitchen-columns">
          <section className="panel kitchen-col kitchen-col-new">
            <h3>New ({newTickets.length})</h3>
            <div className="ticket-list">
              {newTickets.length === 0 ? (
                <p className="muted">No new items.</p>
              ) : (
                newTickets.map((t) => renderTicket(t, 'cooking'))
              )}
            </div>
          </section>

          <section className="panel kitchen-col kitchen-col-cooking">
            <h3>Cooking ({cookingTickets.length})</h3>
            <div className="ticket-list">
              {cookingTickets.length === 0 ? (
                <p className="muted">Nothing currently cooking.</p>
              ) : (
                cookingTickets.map((t) => renderTicket(t, 'cooking'))
              )}
            </div>
          </section>

          <section className="panel kitchen-col kitchen-col-ready">
            <h3>Ready to Serve ({readyTickets.length})</h3>
            <div className="ticket-list">
              {readyTickets.length === 0 ? (
                <p className="muted">No items ready to serve.</p>
              ) : (
                readyTickets.map((t) => renderTicket(t, 'ready'))
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
