import { AlertTriangle, Minus, Plus, RefreshCw, Search, X } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import api, { errorMessage } from '../api.js';
import Modal from '../components/Modal.jsx';
import TableCard from '../components/TableCard.jsx';
import TableForm from '../components/TableForm.jsx';
import TablePanel from '../components/TablePanel.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import useNow from '../hooks/useNow.js';
import usePolling from '../hooks/usePolling.js';

const STATUS_LIST = ['available', 'occupied', 'dirty', 'cleaning', 'reserved'];

export default function Tables() {
  const { user } = useAuth();
  const nowMs = useNow(30000);

  const fetchTables = useCallback(async () => {
    const res = await api.get('/tables');
    return res.data?.tables || [];
  }, []);

  const { data: tablesData, error, loading, updatedAt, reload } = usePolling(fetchTables, 10);
  const tables = useMemo(() => tablesData || [], [tablesData]);

  const [statusFilter, setStatusFilter] = useState('all');
  const [zoneFilter, setZoneFilter] = useState('all');

  const [selectedTableId, setSelectedTableId] = useState(null);
  const [formModal, setFormModal] = useState({ open: false, table: null });

  const [findPartySize, setFindPartySize] = useState(2);
  const [suggestResult, setSuggestResult] = useState(null);
  const [finding, setFinding] = useState(false);

  const isManagerOrAdmin = user?.role === 'admin' || user?.role === 'manager';
  const canSuggest = isManagerOrAdmin || user?.role === 'waiter';

  const statusCounts = useMemo(() => {
    const counts = { all: tables.length };
    for (const s of STATUS_LIST) counts[s] = 0;
    for (const t of tables) {
      if (counts[t.status] !== undefined) counts[t.status] += 1;
    }
    return counts;
  }, [tables]);

  const zones = useMemo(() => {
    return Array.from(new Set(tables.map((t) => t.zone || 'Main Hall'))).sort();
  }, [tables]);

  const filteredTables = useMemo(() => {
    return tables.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      const z = t.zone || 'Main Hall';
      if (zoneFilter !== 'all' && z !== zoneFilter) return false;
      return true;
    });
  }, [tables, statusFilter, zoneFilter]);

  const groupedByZone = useMemo(() => {
    const groups = new Map();
    for (const t of filteredTables) {
      const z = t.zone || 'Main Hall';
      if (!groups.has(z)) groups.set(z, []);
      groups.get(z).push(t);
    }
    return Array.from(groups.entries());
  }, [filteredTables]);

  const selectedTable = useMemo(
    () => tables.find((t) => t._id === selectedTableId) || null,
    [tables, selectedTableId]
  );

  async function handleFindTable() {
    setFinding(true);
    try {
      const res = await api.get(`/tables/suggest?partySize=${findPartySize}`);
      setSuggestResult(res.data);
      if (!res.data?.bestFit) {
        toast.error(`No available table fits ${findPartySize} guests`);
      }
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setFinding(false);
    }
  }

  function getFitState(table) {
    if (!suggestResult) return null;
    if (suggestResult.bestFit?._id === table._id) return 'best';
    if (suggestResult.otherFits?.some((f) => f._id === table._id)) return 'fit';
    if (table.status === 'available' && table.capacity < suggestResult.partySize) {
      return 'too-small';
    }
    return null;
  }

  return (
    <div className="tables-page">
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
          <h2>Floor Map</h2>
          <p className="muted">
            {updatedAt ? `Updated ${updatedAt.toLocaleTimeString()}` : 'Loading tables...'}
          </p>
        </div>

        <div className="header-actions">
          <button type="button" className="btn btn-outline" onClick={reload}>
            <RefreshCw size={16} />
            <span>Refresh</span>
          </button>
          {isManagerOrAdmin && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setFormModal({ open: true, table: null })}
            >
              <Plus size={16} />
              <span>Add Table</span>
            </button>
          )}
        </div>
      </div>

      {canSuggest && (
        <section className="panel find-bar">
          <div className="find-bar-left">
            <strong>Find a table</strong>
            <div className="stepper">
              <button
                type="button"
                className="icon-btn"
                aria-label="Decrease party size"
                disabled={finding || findPartySize <= 1}
                onClick={() => setFindPartySize((p) => Math.max(1, p - 1))}
              >
                <Minus size={16} />
              </button>
              <strong className="stepper-value">{findPartySize}</strong>
              <button
                type="button"
                className="icon-btn"
                aria-label="Increase party size"
                disabled={finding || findPartySize >= 20}
                onClick={() => setFindPartySize((p) => Math.min(20, p + 1))}
              >
                <Plus size={16} />
              </button>
            </div>
            <span className="muted">guests</span>
          </div>

          <div className="find-bar-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={finding}
              onClick={handleFindTable}
            >
              <Search size={16} />
              <span>{finding ? 'Finding...' : 'Suggest Table'}</span>
            </button>
            {suggestResult && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setSuggestResult(null)}
              >
                <X size={16} />
                <span>Clear</span>
              </button>
            )}
          </div>
        </section>
      )}

      <div className="filter-stack">
        <div className="chip-row" role="tablist" aria-label="Filter by status">
          <button
            type="button"
            className={`filter-chip ${statusFilter === 'all' ? 'active' : ''}`}
            onClick={() => setStatusFilter('all')}
          >
            <span>All</span>
            <strong>{statusCounts.all}</strong>
          </button>
          {STATUS_LIST.map((s) => (
            <button
              key={s}
              type="button"
              className={`filter-chip status-${s} ${statusFilter === s ? 'active' : ''}`}
              onClick={() => setStatusFilter(s)}
            >
              <span className="status-dot" />
              <span>{s}</span>
              <strong>{statusCounts[s]}</strong>
            </button>
          ))}
        </div>

        <div className="zone-tabs" role="tablist" aria-label="Filter by zone">
          <button
            type="button"
            className={`zone-tab ${zoneFilter === 'all' ? 'active' : ''}`}
            onClick={() => setZoneFilter('all')}
          >
            All Zones
          </button>
          {zones.map((z) => (
            <button
              key={z}
              type="button"
              className={`zone-tab ${zoneFilter === z ? 'active' : ''}`}
              onClick={() => setZoneFilter(z)}
            >
              {z}
            </button>
          ))}
        </div>
      </div>

      {loading && tables.length === 0 ? (
        <div className="panel">
          <p className="muted">Loading floor map...</p>
        </div>
      ) : groupedByZone.length === 0 ? (
        <div className="panel">
          <p className="muted">No tables match the current filters.</p>
        </div>
      ) : (
        <div className="zone-sections">
          {groupedByZone.map(([zoneName, zoneTables]) => (
            <section key={zoneName} className="zone-section">
              <h3 className="zone-heading">
                <span>{zoneName}</span>
                <span className="muted">({zoneTables.length})</span>
              </h3>
              <div className="tables-grid">
                {zoneTables.map((table) => (
                  <TableCard
                    key={table._id}
                    table={table}
                    nowMs={nowMs}
                    fit={getFitState(table)}
                    onClick={(t) => setSelectedTableId(t._id)}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(selectedTable)}
        onClose={() => setSelectedTableId(null)}
        title={selectedTable ? `Table ${selectedTable.tableNumber}` : 'Table'}
      >
        {selectedTable && (
          <TablePanel
            table={selectedTable}
            onClose={() => setSelectedTableId(null)}
            onReload={reload}
            onEdit={(t) => {
              setSelectedTableId(null);
              setFormModal({ open: true, table: t });
            }}
          />
        )}
      </Modal>

      <Modal
        open={formModal.open}
        onClose={() => setFormModal({ open: false, table: null })}
        title={formModal.table ? `Edit Table ${formModal.table.tableNumber}` : 'Add Table'}
      >
        <TableForm
          initialTable={formModal.table}
          zones={zones}
          onCancel={() => setFormModal({ open: false, table: null })}
          onSaved={async () => {
            setFormModal({ open: false, table: null });
            await reload();
          }}
        />
      </Modal>
    </div>
  );
}
