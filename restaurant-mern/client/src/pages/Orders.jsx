import { AlertTriangle, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api.js';
import useNow from '../hooks/useNow.js';
import usePolling from '../hooks/usePolling.js';
import { money } from '../utils/format.js';
import { clock, duration, minutesSince } from '../utils/time.js';

const ORDER_STATUSES = ['open', 'billed', 'settled', 'cancelled'];

export default function Orders() {
  const [statusFilter, setStatusFilter] = useState('open');
  const [page, setPage] = useState(1);
  const nowMs = useNow(30000);

  const fetchOrders = useCallback(async () => {
    const params = new URLSearchParams({
      page: String(page),
      limit: '20',
    });
    if (statusFilter !== 'all') {
      params.set('status', statusFilter);
    }
    const res = await api.get(`/orders?${params.toString()}`);
    return res.data;
  }, [statusFilter, page]);

  const { data, error, loading, updatedAt, reload } = usePolling(fetchOrders, 10, [
    statusFilter,
    page,
  ]);

  const orders = data?.orders || [];
  const totalPages = data?.totalPages || 1;
  const total = data?.total || 0;

  return (
    <div className="orders-page">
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
          <h2>Orders</h2>
          <p className="muted">
            {total} {statusFilter === 'all' ? 'total' : statusFilter} orders
            {updatedAt ? ` · Updated ${updatedAt.toLocaleTimeString()}` : ''}
          </p>
        </div>

        <button type="button" className="btn btn-outline" onClick={reload}>
          <RefreshCw size={16} />
          <span>Refresh</span>
        </button>
      </div>

      <div className="chip-row" role="tablist" aria-label="Filter orders by status">
        {ORDER_STATUSES.map((s) => (
          <button
            key={s}
            type="button"
            className={`filter-chip ${statusFilter === s ? 'active' : ''}`}
            onClick={() => {
              setStatusFilter(s);
              setPage(1);
            }}
          >
            <span>{s}</span>
          </button>
        ))}
        <button
          type="button"
          className={`filter-chip ${statusFilter === 'all' ? 'active' : ''}`}
          onClick={() => {
            setStatusFilter('all');
            setPage(1);
          }}
        >
          <span>All</span>
        </button>
      </div>

      {loading && !data ? (
        <div className="panel">
          <p className="muted">Loading orders...</p>
        </div>
      ) : orders.length === 0 ? (
        <div className="panel">
          <p className="muted">No orders found for this status.</p>
        </div>
      ) : (
        <div className="panel orders-list-panel">
          <div className="orders-list">
            {orders.map((order) => {
              const activeItems = (order.items || []).filter((i) => i.status !== 'cancelled');
              const servedCount = activeItems.filter((i) => i.status === 'served').length;
              const endRef = order.settledAt ? new Date(order.settledAt).getTime() : nowMs;
              const stayMins = minutesSince(order.seatedAt, endRef);

              return (
                <Link key={order._id} to={`/orders/${order._id}`} className="order-row-link">
                  <div className="order-row-main">
                    <div className="order-row-title">
                      <strong>Table {order.table?.tableNumber || '—'}</strong>
                      <span className="muted">· {order.table?.zone || 'Main Hall'}</span>
                      <span className={`order-status-pill status-${order.status}`}>
                        {order.status}
                      </span>
                    </div>
                    <div className="order-row-meta">
                      <span>{order.partySize} guests</span>
                      <span>· Waiter: {order.waiter?.name || '—'}</span>
                      <span>
                        · Seated {clock(order.seatedAt)} ({duration(stayMins)})
                      </span>
                    </div>
                  </div>

                  <div className="order-row-right">
                    <strong>{money(order.runningTotal)}</strong>
                    <span className="muted">
                      {servedCount}/{activeItems.length} served
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div className="pagination-bar">
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft size={16} />
                <span>Previous</span>
              </button>
              <span className="muted">
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                <span>Next</span>
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
