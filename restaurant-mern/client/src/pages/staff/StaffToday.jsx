import { AlertTriangle, ChefHat, RefreshCw, Users, UserX, Utensils } from 'lucide-react';
import { useCallback, useState } from 'react';
import toast from 'react-hot-toast';
import api, { errorMessage } from '../../api.js';
import StatCard from '../../components/StatCard.jsx';
import usePolling from '../../hooks/usePolling.js';
import { clock } from '../../utils/time.js';

export default function StaffToday() {
  const [busyId, setBusyId] = useState(null);

  const fetchToday = useCallback(async () => {
    const [onDutyRes, workloadRes] = await Promise.all([
      api.get('/shifts/on-duty'),
      api.get('/staff/workload'),
    ]);
    return {
      onDutyData: onDutyRes.data || {},
      workloadData: workloadRes.data || {},
    };
  }, []);

  const { data, error, loading, reload } = usePolling(fetchToday, 15);

  const onDutyData = data?.onDutyData || {};
  const workloadData = data?.workloadData || {};
  const byRole = onDutyData.byRole || {};
  const notArrived = onDutyData.notArrived || [];
  const chefs = workloadData.byRole?.chef || [];
  const waiters = workloadData.byRole?.waiter || [];

  async function handleMarkAbsent(shiftId, name) {
    setBusyId(shiftId);
    try {
      await api.patch(`/shifts/${shiftId}/status`, { status: 'absent', notes: 'Marked absent from Today view' });
      toast.success(`${name} marked absent`);
      await reload();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  if (loading && !data) {
    return (
      <div className="panel">
        <p className="muted">Loading on-duty staff...</p>
      </div>
    );
  }

  return (
    <div className="staff-subpage">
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

      <section className="stats-grid">
        <StatCard
          label="On Duty Now"
          value={(onDutyData.onDuty || []).length}
          icon={Users}
          tone="terracotta"
        />
        <StatCard
          label="Chefs Active"
          value={chefs.length}
          sublabel={
            workloadData.suggestedChef
              ? `Least busy: ${workloadData.suggestedChef.name}`
              : 'No chef checked in'
          }
          icon={ChefHat}
        />
        <StatCard
          label="Waiters Active"
          value={waiters.length}
          icon={Utensils}
        />
        <StatCard
          label="Not Arrived"
          value={notArrived.length}
          icon={UserX}
          tone={notArrived.length > 0 ? 'warn' : 'default'}
        />
      </section>

      {notArrived.length > 0 && (
        <section className="panel">
          <h3>Not Arrived ({notArrived.length})</h3>
          <div className="upcoming-list">
            {notArrived.map((shift) => (
              <div key={shift._id} className="upcoming-row">
                <div>
                  <strong>{shift.staff?.name || 'Staff'}</strong>
                  <span className="muted">
                    {' '}
                    · {shift.staff?.role} · {shift.startTime}–{shift.endTime} ({shift.zone})
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={busyId === shift._id}
                  onClick={() => handleMarkAbsent(shift._id, shift.staff?.name || 'Staff')}
                >
                  Mark Absent
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="panel">
        <h3>On Duty by Role</h3>
        {Object.keys(byRole).length === 0 ? (
          <p className="muted">No staff currently checked in.</p>
        ) : (
          <div className="role-groups">
            {Object.entries(byRole).map(([role, members]) => (
              <div key={role} className="role-group">
                <h4 className="capitalize">{role}</h4>
                <div className="chip-row">
                  {members.map((m) => (
                    <span key={m.staffId} className="status-chip">
                      <strong>{m.name}</strong>
                      <span className="muted">in {clock(m.checkIn)}</span>
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="dashboard-grid">
        <section className="panel">
          <h3>Chef Workload</h3>
          {chefs.length === 0 ? (
            <p className="muted">No chefs on duty.</p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Chef</th>
                    <th>Active Load</th>
                    <th>Done Today</th>
                    <th>Avg Prep</th>
                  </tr>
                </thead>
                <tbody>
                  {chefs.map((c) => (
                    <tr key={c.staffId}>
                      <td>{c.name}</td>
                      <td>{c.load}</td>
                      <td>{c.completedToday}</td>
                      <td>{c.avgPrepMins}m</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="panel">
          <h3>Waiter Workload</h3>
          {waiters.length === 0 ? (
            <p className="muted">No waiters on duty.</p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Waiter</th>
                    <th>Active Tables</th>
                    <th>Orders Today</th>
                  </tr>
                </thead>
                <tbody>
                  {waiters.map((w) => (
                    <tr key={w.staffId}>
                      <td>{w.name}</td>
                      <td>{w.activeTables}</td>
                      <td>{w.ordersToday}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
