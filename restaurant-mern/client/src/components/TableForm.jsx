import { useState } from 'react';
import toast from 'react-hot-toast';
import api, { errorMessage } from '../api.js';

export default function TableForm({ initialTable = null, zones = [], onSaved, onCancel }) {
  const [tableNumber, setTableNumber] = useState(initialTable?.tableNumber || '');
  const [capacity, setCapacity] = useState(initialTable?.capacity || 4);
  const [zone, setZone] = useState(initialTable?.zone || 'Main Hall');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const isEdit = Boolean(initialTable?._id);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    const payload = {
      tableNumber: tableNumber.trim(),
      capacity: Number(capacity),
      zone: zone.trim() || 'Main Hall',
    };

    try {
      if (isEdit) {
        await api.put(`/tables/${initialTable._id}`, payload);
        toast.success(`Updated ${payload.tableNumber}`);
      } else {
        await api.post('/tables', payload);
        toast.success(`Added ${payload.tableNumber}`);
      }
      await onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  const zoneOptions = Array.from(new Set(['Main Hall', 'Window', 'Patio', 'VIP', ...zones]));

  return (
    <form className="table-form" onSubmit={handleSubmit}>
      {error && (
        <div className="alert-banner alert-error" role="alert">
          <span>{error}</span>
        </div>
      )}

      <label className="field">
        <span>Table Number</span>
        <input
          type="text"
          value={tableNumber}
          onChange={(e) => setTableNumber(e.target.value)}
          placeholder="e.g. T7"
          required
          disabled={submitting}
        />
      </label>

      <label className="field">
        <span>Capacity (seats)</span>
        <input
          type="number"
          min={1}
          max={24}
          value={capacity}
          onChange={(e) => setCapacity(e.target.value)}
          required
          disabled={submitting}
        />
      </label>

      <label className="field">
        <span>Zone</span>
        <input
          type="text"
          list="table-zones-datalist"
          value={zone}
          onChange={(e) => setZone(e.target.value)}
          placeholder="Main Hall"
          required
          disabled={submitting}
        />
        <datalist id="table-zones-datalist">
          {zoneOptions.map((z) => (
            <option key={z} value={z} />
          ))}
        </datalist>
      </label>

      <div className="panel-actions">
        <button type="button" className="btn btn-outline" onClick={onCancel} disabled={submitting}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Table'}
        </button>
      </div>
    </form>
  );
}
