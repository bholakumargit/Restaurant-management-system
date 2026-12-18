import { RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import api, { errorMessage } from '../../api.js';
import { dateKey } from '../../utils/time.js';

export default function Attendance() {
  const now = new Date();
  const firstOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

  const [from, setFrom] = useState(dateKey(firstOfMonth));
  const [to, setTo] = useState(dateKey(now));
  const [report, setReport] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadReport = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get(`/staff/attendance?from=${from}&to=${to}`);
      setReport(res.data?.report || []);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [from, to]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  return (
    <div className="staff-subpage">
      <section className="panel roster-toolbar">
        <div className="header-actions">
          <label className="inline-field">
            <span>From</span>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label className="inline-field">
            <span>To</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
        </div>

        <button type="button" className="btn btn-outline btn-sm" onClick={loadReport}>
          <RefreshCw size={15} />
          <span>Refresh</span>
        </button>
      </section>

      <section className="panel">
        {loading && report.length === 0 ? (
          <p className="muted">Loading attendance report...</p>
        ) : report.length === 0 ? (
          <p className="muted">No attendance records in this date range.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Staff</th>
                  <th>Role</th>
                  <th>Shifts</th>
                  <th>Present</th>
                  <th>Absent</th>
                  <th>Leave</th>
                  <th>Times Late</th>
                  <th>Late Mins</th>
                  <th>Hours</th>
                  <th>Attendance %</th>
                </tr>
              </thead>
              <tbody>
                {report.map((row) => (
                  <tr key={row.staffId}>
                    <td>
                      <strong>{row.name}</strong>
                    </td>
                    <td>
                      <span className="role-badge">{row.role}</span>
                    </td>
                    <td>{row.totalShifts}</td>
                    <td>{row.present}</td>
                    <td>{row.absent}</td>
                    <td>{row.leave}</td>
                    <td>{row.timesLate}</td>
                    <td>{row.lateMinutes}m</td>
                    <td>{row.hoursWorked}h</td>
                    <td>
                      <strong className={row.attendancePct < 80 ? 'unavail-reason' : ''}>
                        {row.attendancePct}%
                      </strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
