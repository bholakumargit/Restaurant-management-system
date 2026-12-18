import { AlertTriangle, Calendar, Clock, LogIn, LogOut, RefreshCw } from 'lucide-react';
import { useCallback, useState } from 'react';
import toast from 'react-hot-toast';
import api, { errorMessage } from '../api.js';
import useNow from '../hooks/useNow.js';
import usePolling from '../hooks/usePolling.js';
import { clock, dateKey, duration, minutesSince, shortDate } from '../utils/time.js';

export default function MyShift() {
  const nowMs = useNow(30000);
  const [busyId, setBusyId] = useState(null);

  const fetchShifts = useCallback(async () => {
    const todayStr = dateKey(new Date());
    const [todayRes, mineRes] = await Promise.all([
      api.get('/shifts/mine/today'),
      api.get(`/shifts/mine?from=${todayStr}`),
    ]);

    return {
      today: todayRes.data?.shifts || [],
      upcoming: mineRes.data?.shifts || [],
    };
  }, []);

  const { data, error, loading, reload } = usePolling(fetchShifts, 15);

  const todayShifts = data?.today || [];
  const upcomingShifts = (data?.upcoming || []).filter(
    (s) => dateKey(s.startAt) > dateKey(new Date())
  );

  async function handleCheckIn(shiftId) {
    setBusyId(shiftId);
    try {
      await api.patch(`/shifts/${shiftId}/check-in`);
      toast.success('Checked in successfully');
      await reload();
    } catch (err) {
      toast.error(errorMessage(err));
      await reload();
    } finally {
      setBusyId(null);
    }
  }

  async function handleCheckOut(shiftId) {
    setBusyId(shiftId);
    try {
      await api.patch(`/shifts/${shiftId}/check-out`);
      toast.success('Checked out successfully');
      await reload();
    } catch (err) {
      toast.error(errorMessage(err));
      await reload();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="my-shift-page">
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
          <h2>My Shift</h2>
          <p className="muted">{shortDate(new Date())}</p>
        </div>
        <button type="button" className="btn btn-outline" onClick={reload}>
          <RefreshCw size={16} />
          <span>Refresh</span>
        </button>
      </div>

      {loading && !data ? (
        <div className="panel">
          <p className="muted">Loading your shifts...</p>
        </div>
      ) : (
        <>
          <section className="panel">
            <h3>Today&apos;s Shift</h3>
            {todayShifts.length === 0 ? (
              <p className="muted">You have no shift scheduled for today.</p>
            ) : (
              <div className="shift-cards">
                {todayShifts.map((shift) => {
                  const workedLive =
                    shift.checkIn && !shift.checkOut
                      ? minutesSince(shift.checkIn, nowMs)
                      : shift.workedMinutes || 0;

                  const checkInWindowStart = new Date(
                    new Date(shift.startAt).getTime() - 30 * 60 * 1000
                  );
                  const notOpenYet =
                    shift.status === 'scheduled' && !shift.canCheckIn && nowMs < checkInWindowStart.getTime();

                  return (
                    <article key={shift._id} className="shift-card">
                      <div className="shift-card-head">
                        <div>
                          <strong>
                            {shift.startTime} – {shift.endTime}
                          </strong>
                          <div className="muted">Zone: {shift.zone || 'Main Hall'}</div>
                        </div>
                        <span className={`shift-status-pill status-${shift.status}`}>
                          {shift.status}
                        </span>
                      </div>

                      <div className="shift-metrics">
                        {shift.checkIn && (
                          <div>
                            <span className="muted">Checked In</span>
                            <strong>{clock(shift.checkIn)}</strong>
                          </div>
                        )}
                        {shift.checkOut && (
                          <div>
                            <span className="muted">Checked Out</span>
                            <strong>{clock(shift.checkOut)}</strong>
                          </div>
                        )}
                        {(shift.checkIn || shift.workedMinutes > 0) && (
                          <div>
                            <span className="muted">Worked</span>
                            <strong>{duration(workedLive)}</strong>
                          </div>
                        )}
                        {shift.lateMinutes > 0 && (
                          <div>
                            <span className="muted">Late</span>
                            <strong className="unavail-reason">{shift.lateMinutes}m</strong>
                          </div>
                        )}
                      </div>

                      {shift.autoClosed && (
                        <p className="muted">
                          Note: This shift was auto-closed after the shift ended.
                        </p>
                      )}

                      {notOpenYet && (
                        <p className="muted">
                          <Clock size={14} /> Check-in opens at {clock(checkInWindowStart)} (30m before shift).
                        </p>
                      )}

                      {shift.canCheckIn && (
                        <button
                          type="button"
                          className="btn btn-primary btn-lg full-width"
                          disabled={busyId === shift._id}
                          onClick={() => handleCheckIn(shift._id)}
                        >
                          <LogIn size={18} />
                          <span>{busyId === shift._id ? 'Checking in...' : 'Check In'}</span>
                        </button>
                      )}

                      {shift.canCheckOut && (
                        <button
                          type="button"
                          className="btn btn-primary btn-lg full-width"
                          disabled={busyId === shift._id}
                          onClick={() => handleCheckOut(shift._id)}
                        >
                          <LogOut size={18} />
                          <span>{busyId === shift._id ? 'Checking out...' : 'Check Out'}</span>
                        </button>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <section className="panel">
            <h3>Upcoming Shifts ({upcomingShifts.length})</h3>
            {upcomingShifts.length === 0 ? (
              <p className="muted">No upcoming shifts scheduled.</p>
            ) : (
              <div className="upcoming-list">
                {upcomingShifts.map((s) => (
                  <div key={s._id} className="upcoming-row">
                    <div>
                      <strong>
                        <Calendar size={14} /> {shortDate(s.startAt)}
                      </strong>
                      <span className="muted">
                        {' '}
                        · {s.startTime} – {s.endTime} ({s.zone})
                      </span>
                    </div>
                    <span className={`shift-status-pill status-${s.status}`}>{s.status}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
