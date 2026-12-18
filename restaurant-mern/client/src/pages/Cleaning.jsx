import { AlertTriangle, CheckCircle2, Clock, RefreshCw, Sparkles } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import api, { errorMessage } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import useNow from '../hooks/useNow.js';
import usePolling from '../hooks/usePolling.js';
import { duration, minutesSince } from '../utils/time.js';

export default function Cleaning() {
  const { user } = useAuth();
  const nowMs = useNow(30000);
  const [busyId, setBusyId] = useState(null);

  const fetchQueue = useCallback(async () => {
    const res = await api.get('/tables/cleaning-queue');
    return res.data || { waiting: [], cleaning: [] };
  }, []);

  const { data, error, loading, updatedAt, reload } = usePolling(fetchQueue, 8);

  const waiting = useMemo(() => {
    const list = data?.waiting || [];
    return [...list].sort(
      (a, b) =>
        new Date(a.statusChangedAt || a.updatedAt).getTime() -
        new Date(b.statusChangedAt || b.updatedAt).getTime()
    );
  }, [data]);

  const cleaning = data?.cleaning || [];
  const isManagerOrAdmin = user?.role === 'admin' || user?.role === 'manager';
  const currentUserId = String(user?.id || user?._id || '');

  async function handleStartCleaning(table) {
    setBusyId(table._id);
    try {
      await api.post(`/tables/${table._id}/start-cleaning`);
      toast.success(`Started cleaning ${table.tableNumber}`);
      await reload();
    } catch (err) {
      toast.error(errorMessage(err));
      await reload();
    } finally {
      setBusyId(null);
    }
  }

  async function handleMarkClean(table) {
    setBusyId(table._id);
    try {
      await api.post(`/tables/${table._id}/mark-clean`);
      toast.success(`${table.tableNumber} marked available`);
      await reload();
    } catch (err) {
      toast.error(errorMessage(err));
      await reload();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="cleaning-page">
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
          <h2>Cleaning Queue</h2>
          <p className="muted">
            Auto-refreshes every 8s
            {updatedAt ? ` · Updated ${updatedAt.toLocaleTimeString()}` : ''}
          </p>
        </div>
        <button type="button" className="btn btn-outline" onClick={reload}>
          <RefreshCw size={16} />
          <span>Refresh</span>
        </button>
      </div>

      {loading && !data ? (
        <div className="panel">
          <p className="muted">Loading cleaning queue...</p>
        </div>
      ) : (
        <div className="cleaning-columns">
          <section className="panel">
            <h3>Waiting to Clean ({waiting.length})</h3>
            {waiting.length === 0 ? (
              <p className="muted">No dirty tables waiting.</p>
            ) : (
              <div className="queue-list">
                {waiting.map((table) => {
                  const waitMins = minutesSince(table.statusChangedAt || table.updatedAt, nowMs);
                  const urgency =
                    waitMins >= 20 ? 'urgent-red' : waitMins >= 10 ? 'urgent-amber' : '';

                  return (
                    <article key={table._id} className={`queue-card ${urgency}`}>
                      <div className="queue-card-top">
                        <div>
                          <strong>Table {table.tableNumber}</strong>
                          <span className="muted">
                            {' '}
                            · {table.zone} ({table.capacity} seats)
                          </span>
                        </div>
                        <span className={`wait-badge ${urgency}`}>
                          <Clock size={14} />
                          <span>{duration(waitMins)}</span>
                        </span>
                      </div>

                      <button
                        type="button"
                        className="btn btn-primary full-width"
                        disabled={busyId === table._id}
                        onClick={() => handleStartCleaning(table)}
                      >
                        <Sparkles size={16} />
                        <span>{busyId === table._id ? 'Starting...' : 'Start Cleaning'}</span>
                      </button>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <section className="panel">
            <h3>Being Cleaned ({cleaning.length})</h3>
            {cleaning.length === 0 ? (
              <p className="muted">No tables currently being cleaned.</p>
            ) : (
              <div className="queue-list">
                {cleaning.map((table) => {
                  const cleanMins = minutesSince(table.statusChangedAt || table.updatedAt, nowMs);
                  const ownerId = String(table.cleanedBy?._id || table.cleanedBy || '');
                  const canMarkClean = isManagerOrAdmin || !ownerId || ownerId === currentUserId;

                  return (
                    <article key={table._id} className="queue-card">
                      <div className="queue-card-top">
                        <div>
                          <strong>Table {table.tableNumber}</strong>
                          <span className="muted">
                            {' '}
                            · {table.zone} · Cleaner: {table.cleanedBy?.name || 'Staff'}
                          </span>
                        </div>
                        <span className="wait-badge">
                          <Clock size={14} />
                          <span>{duration(cleanMins)}</span>
                        </span>
                      </div>

                      <button
                        type="button"
                        className="btn btn-primary full-width"
                        disabled={busyId === table._id || !canMarkClean}
                        onClick={() => handleMarkClean(table)}
                      >
                        <CheckCircle2 size={16} />
                        <span>
                          {!canMarkClean
                            ? `Assigned to ${table.cleanedBy?.name || 'another cleaner'}`
                            : busyId === table._id
                              ? 'Updating...'
                              : 'Mark Clean'}
                        </span>
                      </button>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
