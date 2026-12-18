import { Clock, Sparkles, UserCheck, Users } from 'lucide-react';
import { duration, minutesSince } from '../utils/time.js';

export default function TableCard({ table, nowMs, fit = null, onClick }) {
  const mins = minutesSince(table.statusChangedAt || table.updatedAt, nowMs);
  const staffName =
    table.status === 'occupied'
      ? table.assignedWaiter?.name
      : table.status === 'cleaning'
        ? table.cleanedBy?.name
        : null;

  const fitClass = fit ? `fit-${fit}` : '';

  return (
    <button
      type="button"
      className={`table-card status-${table.status} ${fitClass}`}
      onClick={() => onClick(table)}
    >
      <div className="table-card-head">
        <span className="table-number">{table.tableNumber}</span>
        <span className="table-seats">
          <Users size={14} />
          <span>{table.capacity}</span>
        </span>
      </div>

      <div className="table-card-status">
        <span className={`status-badge status-${table.status}`}>{table.status}</span>
        {fit === 'best' && <span className="fit-tag fit-tag-best">Best fit</span>}
        {fit === 'fit' && <span className="fit-tag fit-tag-ok">Fits</span>}
      </div>

      <div className="table-card-meta">
        <span className="meta-line">
          <Clock size={13} />
          <span>{duration(mins)}</span>
        </span>
        {staffName && (
          <span className="meta-line">
            {table.status === 'cleaning' ? <Sparkles size={13} /> : <UserCheck size={13} />}
            <span className="truncate">{staffName}</span>
          </span>
        )}
      </div>
    </button>
  );
}
