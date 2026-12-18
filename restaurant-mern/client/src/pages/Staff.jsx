import { useState } from 'react';
import Attendance from './staff/Attendance.jsx';
import People from './staff/People.jsx';
import Roster from './staff/Roster.jsx';
import StaffToday from './staff/StaffToday.jsx';

const TABS = [
  { id: 'today', label: 'Today' },
  { id: 'roster', label: 'Roster' },
  { id: 'people', label: 'People' },
  { id: 'attendance', label: 'Attendance' },
];

export default function Staff() {
  const [tab, setTab] = useState('today');

  return (
    <div className="staff-page">
      <div className="section-header">
        <div>
          <h2>Staff & Scheduling</h2>
          <p className="muted">Live attendance, weekly roster, team directory, and reports</p>
        </div>
      </div>

      <div className="zone-tabs" role="tablist" aria-label="Staff sections">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`zone-tab ${tab === t.id ? 'active' : ''}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'today' && <StaffToday />}
      {tab === 'roster' && <Roster />}
      {tab === 'people' && <People />}
      {tab === 'attendance' && <Attendance />}
    </div>
  );
}
