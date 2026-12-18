import { CalendarPlus, ChevronLeft, ChevronRight, Plus, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import api, { errorMessage } from '../../api.js';
import Modal from '../../components/Modal.jsx';
import { addDays, clock, dateKey, mondayOf, shortDate, toLocalInput } from '../../utils/time.js';

const ROLES = ['all', 'chef', 'waiter', 'cashier', 'cleaner', 'manager', 'admin'];

export default function Roster() {
  const [weekStart, setWeekStart] = useState(() => mondayOf(new Date()));
  const [roleFilter, setRoleFilter] = useState('all');
  const [shifts, setShifts] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);

  const [shiftModal, setShiftModal] = useState({
    open: false,
    shift: null,
    staffId: '',
    dayStr: '',
  });
  const [bulkOpen, setBulkOpen] = useState(false);

  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)),
    [weekStart]
  );

  const fromStr = dateKey(weekDays[0]);
  const toStr = dateKey(weekDays[6]);

  const loadRoster = useCallback(async () => {
    setLoading(true);
    try {
      const [shiftsRes, usersRes] = await Promise.all([
        api.get(`/shifts?from=${fromStr}&to=${toStr}`),
        api.get('/users?isActive=true'),
      ]);
      setShifts(shiftsRes.data?.shifts || []);
      setUsers(usersRes.data?.users || []);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [fromStr, toStr]);

  useEffect(() => {
    loadRoster();
  }, [loadRoster]);

  const filteredUsers = useMemo(() => {
    return users
      .filter((u) => (roleFilter === 'all' ? true : u.role === roleFilter))
      .sort((a, b) => a.role.localeCompare(b.role) || a.name.localeCompare(b.name));
  }, [users, roleFilter]);

  const shiftMap = useMemo(() => {
    const map = new Map();
    for (const s of shifts) {
      const staffId = String(s.staff?._id || s.staff);
      const day = dateKey(s.startAt);
      const key = `${staffId}|${day}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(s);
    }
    return map;
  }, [shifts]);

  function countRoleOnDay(role, dayStr) {
    return shifts.filter((s) => {
      const r = s.staff?.role;
      return r === role && dateKey(s.startAt) === dayStr && s.status !== 'absent' && s.status !== 'leave';
    }).length;
  }

  return (
    <div className="staff-subpage">
      <section className="panel roster-toolbar">
        <div className="header-actions">
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => setWeekStart((w) => addDays(w, -7))}
          >
            <ChevronLeft size={16} />
            <span>Prev Week</span>
          </button>
          <strong>
            {shortDate(weekDays[0])} – {shortDate(weekDays[6])}
          </strong>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => setWeekStart((w) => addDays(w, 7))}
          >
            <span>Next Week</span>
            <ChevronRight size={16} />
          </button>
        </div>

        <div className="header-actions">
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            aria-label="Filter roster by role"
            className="compact-select"
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {r === 'all' ? 'All Roles' : r}
              </option>
            ))}
          </select>
          <button type="button" className="btn btn-outline btn-sm" onClick={loadRoster}>
            <RefreshCw size={15} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setBulkOpen(true)}
          >
            <CalendarPlus size={15} />
            <span>Bulk Assign</span>
          </button>
        </div>
      </section>

      <section className="panel">
        {loading && users.length === 0 ? (
          <p className="muted">Loading week roster...</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table roster-table">
              <thead>
                <tr>
                  <th>Staff</th>
                  {weekDays.map((d) => (
                    <th key={dateKey(d)}>{shortDate(d)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((person) => (
                  <tr key={person._id}>
                    <td>
                      <strong>{person.name}</strong>
                      <div className="muted capitalize">{person.role}</div>
                    </td>
                    {weekDays.map((d) => {
                      const dStr = dateKey(d);
                      const cellShifts = shiftMap.get(`${person._id}|${dStr}`) || [];
                      return (
                        <td key={dStr} className="roster-cell">
                          <div className="roster-cell-inner">
                            {cellShifts.map((s) => (
                              <button
                                key={s._id}
                                type="button"
                                className={`shift-pill status-${s.status}`}
                                onClick={() =>
                                  setShiftModal({
                                    open: true,
                                    shift: s,
                                    staffId: person._id,
                                    dayStr: dStr,
                                  })
                                }
                              >
                                <span>
                                  {s.startTime}–{s.endTime}
                                </span>
                                <small>{s.status}</small>
                              </button>
                            ))}
                            <button
                              type="button"
                              className="roster-add-btn"
                              aria-label={`Add shift for ${person.name} on ${dStr}`}
                              onClick={() =>
                                setShiftModal({
                                  open: true,
                                  shift: null,
                                  staffId: person._id,
                                  dayStr: dStr,
                                })
                              }
                            >
                              <Plus size={14} />
                            </button>
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th>Waiters Scheduled</th>
                  {weekDays.map((d) => (
                    <th key={dateKey(d)}>{countRoleOnDay('waiter', dateKey(d))}</th>
                  ))}
                </tr>
                <tr>
                  <th>Chefs Scheduled</th>
                  {weekDays.map((d) => (
                    <th key={dateKey(d)}>{countRoleOnDay('chef', dateKey(d))}</th>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      <Modal
        open={shiftModal.open}
        onClose={() => setShiftModal({ open: false, shift: null, staffId: '', dayStr: '' })}
        title={shiftModal.shift ? 'Manage Shift' : 'Add Shift'}
      >
        {shiftModal.open && (
          <ShiftModalContent
            shift={shiftModal.shift}
            staffId={shiftModal.staffId}
            dayStr={shiftModal.dayStr}
            users={users}
            onClose={() => setShiftModal({ open: false, shift: null, staffId: '', dayStr: '' })}
            onSaved={async () => {
              setShiftModal({ open: false, shift: null, staffId: '', dayStr: '' });
              await loadRoster();
            }}
          />
        )}
      </Modal>

      <Modal open={bulkOpen} onClose={() => setBulkOpen(false)} title="Bulk Assign Shifts">
        {bulkOpen && (
          <BulkModalContent
            users={users}
            weekDays={weekDays}
            onClose={() => setBulkOpen(false)}
            onDone={loadRoster}
          />
        )}
      </Modal>
    </div>
  );
}

function ShiftModalContent({ shift, staffId, dayStr, users, onClose, onSaved }) {
  const isExisting = Boolean(shift);
  const hasAttendance = Boolean(shift && (shift.checkIn || shift.status !== 'scheduled'));

  const [selectedStaff, setSelectedStaff] = useState(
    shift ? String(shift.staff?._id || shift.staff) : staffId
  );
  const [date, setDate] = useState(shift ? dateKey(shift.startAt) : dayStr);
  const [startTime, setStartTime] = useState(shift?.startTime || '11:00');
  const [endTime, setEndTime] = useState(shift?.endTime || '22:00');
  const [zone, setZone] = useState(shift?.zone || 'Main Hall');
  const [notes, setNotes] = useState(shift?.notes || '');

  const [attStatus, setAttStatus] = useState(shift?.status || 'present');
  const [attCheckIn, setAttCheckIn] = useState(toLocalInput(shift?.checkIn));
  const [attCheckOut, setAttCheckOut] = useState(toLocalInput(shift?.checkOut));

  const [busy, setBusy] = useState(false);

  async function handleSaveShift(e) {
    e.preventDefault();
    setBusy(true);
    try {
      if (isExisting) {
        await api.put(`/shifts/${shift._id}`, { date, startTime, endTime, zone, notes });
        toast.success('Shift updated');
      } else {
        await api.post('/shifts', {
          staff: selectedStaff,
          date,
          startTime,
          endTime,
          zone,
          notes,
        });
        toast.success('Shift created');
      }
      await onSaved();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    setBusy(true);
    try {
      await api.delete(`/shifts/${shift._id}`);
      toast.success('Shift deleted');
      await onSaved();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleSetStatus(status) {
    setBusy(true);
    try {
      await api.patch(`/shifts/${shift._id}/status`, { status, notes });
      toast.success(`Marked ${status}`);
      await onSaved();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleCorrectAttendance(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.put(`/shifts/${shift._id}/attendance`, {
        status: attStatus,
        checkIn: attCheckIn ? new Date(attCheckIn).toISOString() : null,
        checkOut: attCheckOut ? new Date(attCheckOut).toISOString() : null,
        notes,
      });
      toast.success('Attendance corrected');
      await onSaved();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (isExisting && hasAttendance) {
    return (
      <form className="table-form" onSubmit={handleCorrectAttendance}>
        <div className="panel-summary">
          <div>
            <strong>{shift.staff?.name || 'Staff'}</strong>
            <div className="muted">
              {shortDate(shift.startAt)} · {shift.startTime}–{shift.endTime}
            </div>
          </div>
          <span className={`shift-status-pill status-${shift.status}`}>{shift.status}</span>
        </div>

        <div className="muted">
          Check-in: {shift.checkIn ? clock(shift.checkIn) : '—'} · Check-out:{' '}
          {shift.checkOut ? clock(shift.checkOut) : '—'} · Late: {shift.lateMinutes || 0}m ·
          Worked: {shift.workedMinutes || 0}m
        </div>

        <label className="field">
          <span>Status</span>
          <select value={attStatus} onChange={(e) => setAttStatus(e.target.value)} disabled={busy}>
            <option value="scheduled">scheduled</option>
            <option value="present">present</option>
            <option value="absent">absent</option>
            <option value="leave">leave</option>
          </select>
        </label>

        <label className="field">
          <span>Check-in</span>
          <input
            type="datetime-local"
            value={attCheckIn}
            onChange={(e) => setAttCheckIn(e.target.value)}
            disabled={busy}
          />
        </label>

        <label className="field">
          <span>Check-out</span>
          <input
            type="datetime-local"
            value={attCheckOut}
            onChange={(e) => setAttCheckOut(e.target.value)}
            disabled={busy}
          />
        </label>

        <label className="field">
          <span>Notes</span>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} disabled={busy} />
        </label>

        <div className="panel-actions">
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Saving...' : 'Correct Attendance'}
          </button>
        </div>
      </form>
    );
  }

  return (
    <form className="table-form" onSubmit={handleSaveShift}>
      {!isExisting && (
        <label className="field">
          <span>Staff</span>
          <select value={selectedStaff} onChange={(e) => setSelectedStaff(e.target.value)} required>
            {users.map((u) => (
              <option key={u._id} value={u._id}>
                {u.name} ({u.role})
              </option>
            ))}
          </select>
        </label>
      )}

      <label className="field">
        <span>Date</span>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
      </label>

      <div className="discount-grid">
        <label className="field">
          <span>Start Time</span>
          <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} required />
        </label>
        <label className="field">
          <span>End Time</span>
          <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} required />
        </label>
      </div>

      <div className="discount-grid">
        <label className="field">
          <span>Zone</span>
          <input value={zone} onChange={(e) => setZone(e.target.value)} />
        </label>
        <label className="field">
          <span>Notes</span>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
      </div>

      <div className="panel-actions">
        <button type="button" className="btn btn-outline" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Saving...' : isExisting ? 'Save Shift' : 'Create Shift'}
        </button>
      </div>

      {isExisting && (
        <div className="manage-section">
          <div className="panel-actions">
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={busy}
              onClick={() => handleSetStatus('leave')}
            >
              Mark Leave
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={busy}
              onClick={() => handleSetStatus('absent')}
            >
              Mark Absent
            </button>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              disabled={busy}
              onClick={handleDelete}
            >
              Delete
            </button>
          </div>
        </div>
      )}
    </form>
  );
}

function BulkModalContent({ users, weekDays, onClose, onDone }) {
  const [selectedStaff, setSelectedStaff] = useState([]);
  const [selectedDays, setSelectedDays] = useState([]);
  const [startTime, setStartTime] = useState('11:00');
  const [endTime, setEndTime] = useState('22:00');
  const [zone, setZone] = useState('Main Hall');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  function toggle(list, setter, value) {
    setter(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (selectedStaff.length === 0 || selectedDays.length === 0) {
      toast.error('Select at least one person and one day');
      return;
    }

    const shifts = [];
    for (const staff of selectedStaff) {
      for (const date of selectedDays) {
        shifts.push({ staff, date, startTime, endTime, zone });
      }
    }

    setBusy(true);
    try {
      const res = await api.post('/shifts/bulk', { shifts });
      setResult(res.data);
      toast.success(`Created ${res.data.created} shifts`);
      await onDone();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="table-form" onSubmit={handleSubmit}>
      <div>
        <strong>Staff</strong>
        <div className="bulk-checks">
          {users.map((u) => (
            <label key={u._id} className="checkbox-row">
              <input
                type="checkbox"
                checked={selectedStaff.includes(u._id)}
                onChange={() => toggle(selectedStaff, setSelectedStaff, u._id)}
              />
              <span>
                {u.name} ({u.role})
              </span>
            </label>
          ))}
        </div>
      </div>

      <div>
        <strong>Days</strong>
        <div className="bulk-checks">
          {weekDays.map((d) => {
            const key = dateKey(d);
            return (
              <label key={key} className="checkbox-row">
                <input
                  type="checkbox"
                  checked={selectedDays.includes(key)}
                  onChange={() => toggle(selectedDays, setSelectedDays, key)}
                />
                <span>{shortDate(d)}</span>
              </label>
            );
          })}
        </div>
      </div>

      <div className="discount-grid">
        <label className="field">
          <span>Start</span>
          <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} required />
        </label>
        <label className="field">
          <span>End</span>
          <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} required />
        </label>
      </div>

      <label className="field">
        <span>Zone</span>
        <input value={zone} onChange={(e) => setZone(e.target.value)} />
      </label>

      {result && (
        <div className="panel-summary">
          <div>
            <strong>Created: {result.created}</strong> · Skipped: {result.skippedCount}
            {result.skipped?.length > 0 && (
              <ul className="skipped-list">
                {result.skipped.map((s) => (
                  <li key={s.index}>
                    {s.date}: {s.reason}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      <div className="panel-actions">
        <button type="button" className="btn btn-outline" onClick={onClose} disabled={busy}>
          Close
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Creating...' : 'Assign Shifts'}
        </button>
      </div>
    </form>
  );
}
