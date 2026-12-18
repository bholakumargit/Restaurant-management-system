import {
  AlertTriangle,
  ChefHat,
  IndianRupee,
  Receipt,
  RefreshCw,
  Sparkles,
  Users,
  Utensils,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import api, { errorMessage } from '../api.js';
import StatCard from '../components/StatCard.jsx';
import { money } from '../utils/format.js';

const TABLE_STATUS_ORDER = ['available', 'occupied', 'dirty', 'cleaning', 'reserved'];

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshError, setRefreshError] = useState('');

  const fetchLive = useCallback(async () => {
    try {
      const res = await api.get('/analytics/live');
      setData(res.data);
      setRefreshError('');
    } catch (err) {
      setRefreshError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLive();
    const timer = setInterval(fetchLive, 15000);
    return () => clearInterval(timer);
  }, [fetchLive]);

  if (loading && !data) {
    return (
      <div className="panel">
        <p className="muted">Loading live floor metrics...</p>
      </div>
    );
  }

  const tables = data?.tables || {};
  const inHouse = data?.inHouse || {};
  const today = data?.today || {};
  const kitchen = data?.kitchenQueue || {};
  const cleaningWait = data?.cleaningWait || [];
  const byZone = data?.byZone || {};

  const kitchenTotal =
    (kitchen.pending || 0) + (kitchen.preparing || 0) + (kitchen.ready || 0);

  return (
    <div className="dashboard-stack">
      {refreshError && (
        <div className="alert-banner alert-error" role="alert">
          <AlertTriangle size={18} />
          <span>Refresh failed: {refreshError}. Showing last known figures.</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={fetchLive}>
            <RefreshCw size={15} />
            <span>Retry</span>
          </button>
        </div>
      )}

      <div className="section-header">
        <div>
          <h2>Live Floor Overview</h2>
          <p className="muted">
            Auto-refreshes every 15s
            {data?.timestamp
              ? ` · Last updated ${new Date(data.timestamp).toLocaleTimeString()}`
              : ''}
          </p>
        </div>
        <button type="button" className="btn btn-outline" onClick={fetchLive}>
          <RefreshCw size={16} />
          <span>Refresh</span>
        </button>
      </div>

      <section className="stats-grid">
        <StatCard
          label="Occupancy"
          value={`${tables.occupancyPct ?? 0}%`}
          sublabel={`${tables.occupied ?? 0} of ${tables.total ?? 0} tables occupied`}
          icon={Utensils}
          tone="terracotta"
        />
        <StatCard
          label="Guests in House"
          value={inHouse.guests ?? 0}
          sublabel={`${inHouse.orders ?? 0} active orders`}
          icon={Users}
        />
        <StatCard
          label="Running Bills"
          value={money(inHouse.liveRevenue ?? 0)}
          sublabel="Open & billed tables"
          icon={Receipt}
        />
        <StatCard
          label="Collected Today"
          value={money(today.revenue ?? 0)}
          sublabel={`${today.paidBills ?? 0} settled bills · ${today.guests ?? 0} guests`}
          icon={IndianRupee}
          tone="success"
        />
        <StatCard
          label="Waiting to Clean"
          value={cleaningWait.length}
          sublabel={`${tables.dirty ?? 0} dirty · ${tables.cleaning ?? 0} cleaning`}
          icon={Sparkles}
          tone={cleaningWait.length > 0 ? 'warn' : 'default'}
        />
        <StatCard
          label="Kitchen Queue"
          value={kitchenTotal}
          sublabel={`${kitchen.pending ?? 0} pending · ${kitchen.preparing ?? 0} cooking · ${kitchen.ready ?? 0} ready`}
          icon={ChefHat}
        />
      </section>

      <section className="dashboard-grid">
        <div className="panel">
          <h3>Table Status</h3>
          <div className="chip-row">
            {TABLE_STATUS_ORDER.map((status) => (
              <span key={status} className={`status-chip status-${status}`}>
                <span className="status-dot" />
                <span>{status}</span>
                <strong>{tables[status] ?? 0}</strong>
              </span>
            ))}
          </div>

          {cleaningWait.length > 0 && (
            <div className="cleaning-list">
              <h4>Cleaning Wait</h4>
              {cleaningWait.map((entry) => (
                <div key={entry.tableId} className="cleaning-row">
                  <span>
                    Table {entry.tableNumber} ({entry.zone})
                  </span>
                  <span className={`status-pill status-${entry.status}`}>
                    {entry.status} · {entry.waitMins}m
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="panel">
          <h3>Zone Occupancy</h3>
          {Object.keys(byZone).length === 0 ? (
            <p className="muted">No table zones configured yet.</p>
          ) : (
            <div className="zone-list">
              {Object.entries(byZone).map(([zone, counts]) => {
                const pct =
                  counts.total > 0 ? Math.round((counts.occupied / counts.total) * 100) : 0;
                return (
                  <div key={zone} className="zone-item">
                    <div className="zone-meta">
                      <strong>{zone}</strong>
                      <span className="muted">
                        {counts.occupied}/{counts.total} occupied ({pct}%)
                      </span>
                    </div>
                    <div className="progress-track" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                      <div className="progress-fill" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
