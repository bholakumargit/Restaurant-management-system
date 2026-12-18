import { AlertTriangle, Banknote, CreditCard, IndianRupee, Receipt, RefreshCw, Smartphone } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import api from '../api.js';
import BillModal from '../components/BillModal.jsx';
import StatCard from '../components/StatCard.jsx';
import usePolling from '../hooks/usePolling.js';
import { money, moneyExact } from '../utils/format.js';
import { clock } from '../utils/time.js';

export default function Billing() {
  const [searchParams, setSearchParams] = useSearchParams();
  const orderQuery = searchParams.get('order');

  const [modalState, setModalState] = useState({
    open: false,
    order: null,
    bill: null,
  });

  const fetchBillingData = useCallback(async () => {
    const [openOrdersRes, pendingRes, paidRes, summaryRes] = await Promise.all([
      api.get('/orders?status=open&limit=50'),
      api.get('/bills?paymentStatus=pending&limit=50'),
      api.get('/bills?paymentStatus=paid&limit=20'),
      api.get('/bills/summary/today'),
    ]);

    return {
      openOrders: openOrdersRes.data?.orders || [],
      pendingBills: pendingRes.data?.bills || [],
      paidBills: paidRes.data?.bills || [],
      summary: summaryRes.data || {},
    };
  }, []);

  const { data, error, loading, updatedAt, reload } = usePolling(fetchBillingData, 10);

  const openOrders = data?.openOrders || [];
  const pendingBills = data?.pendingBills || [];
  const paidBills = data?.paidBills || [];
  const summary = data?.summary || {};

  useEffect(() => {
    if (!orderQuery || !data) return;

    const matchingPending = pendingBills.find(
      (b) => String(b.order?._id || b.order) === String(orderQuery)
    );
    if (matchingPending) {
      setModalState({ open: true, order: null, bill: matchingPending });
      return;
    }

    const matchingOrder = openOrders.find((o) => String(o._id) === String(orderQuery));
    if (matchingOrder) {
      setModalState({ open: true, order: matchingOrder, bill: null });
      return;
    }

    api
      .get(`/orders/${orderQuery}`)
      .then((res) => {
        if (res.data?.order) {
          setModalState({ open: true, order: res.data.order, bill: null });
        }
      })
      .catch(() => {});
  }, [orderQuery, data, pendingBills, openOrders]);

  function closeModal() {
    setModalState({ open: false, order: null, bill: null });
    if (orderQuery) {
      searchParams.delete('order');
      setSearchParams(searchParams, { replace: true });
    }
  }

  return (
    <div className="billing-page">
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
          <h2>Billing & Cashier</h2>
          <p className="muted">
            Auto-refreshes every 10s
            {updatedAt ? ` · Updated ${updatedAt.toLocaleTimeString()}` : ''}
          </p>
        </div>
        <button type="button" className="btn btn-outline" onClick={reload}>
          <RefreshCw size={16} />
          <span>Refresh</span>
        </button>
      </div>

      <section className="stats-grid">
        <StatCard
          label="Collected Today"
          value={money(summary.totalRevenue ?? 0)}
          sublabel={`${summary.paidCount ?? 0} paid · ${summary.pendingCount ?? 0} pending`}
          icon={IndianRupee}
          tone="success"
        />
        <StatCard
          label="Cash"
          value={money(summary.byPaymentMethod?.cash ?? 0)}
          icon={Banknote}
        />
        <StatCard
          label="Card"
          value={money(summary.byPaymentMethod?.card ?? 0)}
          icon={CreditCard}
        />
        <StatCard
          label="UPI"
          value={money(summary.byPaymentMethod?.upi ?? 0)}
          icon={Smartphone}
        />
      </section>

      {loading && !data ? (
        <div className="panel">
          <p className="muted">Loading billing queues...</p>
        </div>
      ) : (
        <div className="billing-sections">
          <section className="panel">
            <h3>Ready to Bill ({openOrders.length})</h3>
            {openOrders.length === 0 ? (
              <p className="muted">No open orders waiting to be billed.</p>
            ) : (
              <div className="billing-list">
                {openOrders.map((ord) => (
                  <div key={ord._id} className="billing-row">
                    <div>
                      <strong>
                        Table {ord.table?.tableNumber || '—'} · {ord.partySize} guests
                      </strong>
                      <div className="muted">
                        Waiter: {ord.waiter?.name || '—'} · Running {money(ord.runningTotal)}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => setModalState({ open: true, order: ord, bill: null })}
                    >
                      <Receipt size={15} />
                      <span>Prepare Bill</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="panel">
            <h3>Awaiting Payment ({pendingBills.length})</h3>
            {pendingBills.length === 0 ? (
              <p className="muted">No pending bills.</p>
            ) : (
              <div className="billing-list">
                {pendingBills.map((b) => (
                  <div key={b._id} className="billing-row">
                    <div>
                      <strong>
                        {b.billNumber} · Table {b.tableNumber || '—'}
                      </strong>
                      <div className="muted">
                        Total {moneyExact(b.total)} · Generated {clock(b.createdAt)}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => setModalState({ open: true, order: null, bill: b })}
                    >
                      <span>Collect Payment</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="panel">
            <h3>Recently Paid ({paidBills.length})</h3>
            {paidBills.length === 0 ? (
              <p className="muted">No paid bills yet.</p>
            ) : (
              <div className="billing-list">
                {paidBills.map((b) => (
                  <div key={b._id} className="billing-row">
                    <div>
                      <strong>
                        {b.billNumber} · Table {b.tableNumber || '—'}
                      </strong>
                      <div className="muted">
                        {moneyExact(b.total)} · {String(b.paymentMethod || '').toUpperCase()} ·{' '}
                        {clock(b.paidAt)}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => setModalState({ open: true, order: null, bill: b })}
                    >
                      <span>Receipt</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      <BillModal
        open={modalState.open}
        order={modalState.order}
        bill={modalState.bill}
        onClose={closeModal}
        onUpdated={async ({ bill: updatedBill }) => {
          await reload();
          if (updatedBill) {
            setModalState({ open: true, order: null, bill: updatedBill });
          }
        }}
      />
    </div>
  );
}
