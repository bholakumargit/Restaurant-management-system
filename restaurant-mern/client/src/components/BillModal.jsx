import { AlertTriangle, Printer, RefreshCw, RotateCcw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import toast from 'react-hot-toast';
import api, { errorMessage } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { moneyExact } from '../utils/format.js';
import BillView from './BillView.jsx';
import Modal from './Modal.jsx';

const PAYMENT_METHODS = ['cash', 'card', 'upi', 'other'];

function buildPreviewBill(order, { discountType, discountValue, discountReason }) {
  if (!order) return null;
  const activeItems = (order.items || []).filter((i) => i.status !== 'cancelled');

  let foodPaise = 0;
  let bevPaise = 0;
  const items = activeItems.map((i) => {
    const unitP = Math.round((Number(i.price) || 0) * 100);
    const qty = Number(i.quantity) || 1;
    const lineP = unitP * qty;
    if (i.category === 'beverage') bevPaise += lineP;
    else foodPaise += lineP;
    return {
      ...i,
      lineTotal: lineP / 100,
    };
  });

  const rawSubP = foodPaise + bevPaise;
  const val = Number(discountValue) || 0;
  let discP = 0;
  if (val > 0) {
    if (discountType === 'percent') {
      discP = Math.round((rawSubP * Math.min(100, val)) / 100);
    } else {
      discP = Math.min(rawSubP, Math.round(val * 100));
    }
  }

  let foodDiscP = 0;
  let bevDiscP = 0;
  if (rawSubP > 0 && discP > 0) {
    foodDiscP = Math.round((discP * foodPaise) / rawSubP);
    bevDiscP = discP - foodDiscP;
  }

  const taxFoodP = Math.max(0, foodPaise - foodDiscP);
  const taxBevP = Math.max(0, bevPaise - bevDiscP);
  const discSubP = taxFoodP + taxBevP;

  const foodTaxP = Math.round(taxFoodP * 0.05);
  const bevTaxP = Math.round(taxBevP * 0.18);
  const serviceP = Math.round(discSubP * 0.1);

  return {
    tableNumber: order.table?.tableNumber || '',
    partySize: order.partySize,
    items,
    subtotal: rawSubP / 100,
    discount: discP / 100,
    discountReason: discP > 0 ? discountReason : '',
    foodTax: foodTaxP / 100,
    beverageTax: bevTaxP / 100,
    serviceCharge: serviceP / 100,
    total: (discSubP + foodTaxP + bevTaxP + serviceP) / 100,
    paymentStatus: 'pending',
  };
}

export default function BillModal({
  open,
  onClose,
  order = null,
  bill = null,
  onUpdated,
}) {
  const { user } = useAuth();
  const isManagerOrAdmin = user?.role === 'admin' || user?.role === 'manager';

  const [discountType, setDiscountType] = useState('percent');
  const [discountValue, setDiscountValue] = useState('');
  const [discountReason, setDiscountReason] = useState('');
  const [forceGenerate, setForceGenerate] = useState(false);

  const [paymentMethod, setPaymentMethod] = useState('card');
  const [cashReceived, setCashReceived] = useState('');
  const [busy, setBusy] = useState(false);
  const [showRecalc, setShowRecalc] = useState(false);

  const unservedCount = useMemo(() => {
    if (!order?.items) return 0;
    return order.items.filter(
      (i) => i.status !== 'cancelled' && i.status !== 'served'
    ).length;
  }, [order]);

  const previewBill = useMemo(() => {
    if (bill) return bill;
    return buildPreviewBill(order, { discountType, discountValue, discountReason });
  }, [bill, order, discountType, discountValue, discountReason]);

  const activeBill = bill || previewBill;
  const changeDue =
    paymentMethod === 'cash' && activeBill
      ? Math.max(0, (Number(cashReceived) || 0) - activeBill.total)
      : 0;

  async function handleGenerateBill() {
    if (!order) return;

    const val = Number(discountValue) || 0;
    if (val > 0 && !discountReason.trim()) {
      toast.error('Please provide a discount reason');
      return;
    }

    setBusy(true);
    try {
      const payload = {
        force: forceGenerate,
      };
      if (val > 0 && isManagerOrAdmin) {
        if (discountType === 'percent') payload.discountPercent = val;
        else payload.discountAmount = val;
        payload.discountReason = discountReason.trim();
      }

      const res = await api.post(`/orders/${order._id}/bill`, payload);
      toast.success(`Generated ${res.data.bill.billNumber}`);
      await onUpdated?.({ bill: res.data.bill, order: null });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handlePayBill() {
    if (!bill) return;
    setBusy(true);
    try {
      const res = await api.patch(`/bills/${bill._id}/pay`, { paymentMethod });
      toast.success(`Payment recorded for ${bill.billNumber}`);
      await onUpdated?.({ bill: res.data.bill, order: null });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleReopenOrder() {
    if (!bill) return;
    setBusy(true);
    try {
      await api.post(`/bills/${bill._id}/reopen`);
      toast.success('Order reopened for editing');
      await onUpdated?.({ bill: null, order: null });
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleRecalculateWithDiscount() {
    if (!bill) return;
    const val = Number(discountValue) || 0;
    if (val <= 0 || !discountReason.trim()) {
      toast.error('Enter a discount value and reason');
      return;
    }

    setBusy(true);
    try {
      const orderId = bill.order?._id || bill.order;
      await api.post(`/bills/${bill._id}/reopen`);
      const payload = {
        force: true,
        discountReason: discountReason.trim(),
      };
      if (discountType === 'percent') payload.discountPercent = val;
      else payload.discountAmount = val;

      const res = await api.post(`/orders/${orderId}/bill`, payload);
      toast.success(`Recalculated ${res.data.bill.billNumber}`);
      setShowRecalc(false);
      await onUpdated?.({ bill: res.data.bill, order: null });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const title = bill
    ? `Bill ${bill.billNumber}`
    : order
      ? `Prepare Bill · Table ${order.table?.tableNumber || ''}`
      : 'Bill';

  return (
    <>
      <Modal open={open} onClose={onClose} title={title}>
        <div className="bill-modal-stack">
          <BillView bill={activeBill} isPreview={!bill} />

          {!bill && order && (
            <div className="panel-block">
              {unservedCount > 0 && (
                <div className="alert-banner alert-warn">
                  <AlertTriangle size={16} />
                  <span>{unservedCount} item(s) are not served yet.</span>
                </div>
              )}

              {unservedCount > 0 && isManagerOrAdmin && (
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={forceGenerate}
                    onChange={(e) => setForceGenerate(e.target.checked)}
                  />
                  <span>Force generate bill with unserved items</span>
                </label>
              )}

              {isManagerOrAdmin && (
                <div className="discount-box">
                  <h4>Manager Discount</h4>
                  <div className="discount-grid">
                    <select
                      value={discountType}
                      onChange={(e) => setDiscountType(e.target.value)}
                      aria-label="Discount type"
                    >
                      <option value="percent">Percent (%)</option>
                      <option value="amount">Amount (₹)</option>
                    </select>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      placeholder="0"
                      value={discountValue}
                      onChange={(e) => setDiscountValue(e.target.value)}
                    />
                  </div>
                  <input
                    type="text"
                    placeholder="Discount reason (required if > 0)"
                    value={discountReason}
                    onChange={(e) => setDiscountReason(e.target.value)}
                  />
                </div>
              )}

              <button
                type="button"
                className="btn btn-primary full-width"
                disabled={busy || (unservedCount > 0 && !forceGenerate)}
                onClick={handleGenerateBill}
              >
                {busy ? 'Generating...' : 'Generate Bill'}
              </button>
            </div>
          )}

          {bill && bill.paymentStatus === 'pending' && (
            <div className="panel-block">
              <div className="payment-methods">
                {PAYMENT_METHODS.map((m) => (
                  <label key={m} className={`radio-pill ${paymentMethod === m ? 'active' : ''}`}>
                    <input
                      type="radio"
                      name="paymentMethod"
                      value={m}
                      checked={paymentMethod === m}
                      onChange={() => setPaymentMethod(m)}
                    />
                    <span>{m.toUpperCase()}</span>
                  </label>
                ))}
              </div>

              {paymentMethod === 'cash' && (
                <div className="cash-box">
                  <label className="field">
                    <span>Cash Received (₹)</span>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={cashReceived}
                      onChange={(e) => setCashReceived(e.target.value)}
                      placeholder={String(bill.total)}
                    />
                  </label>
                  <div className="cash-change">
                    <span>Change</span>
                    <strong>{moneyExact(changeDue)}</strong>
                  </div>
                </div>
              )}

              <button
                type="button"
                className="btn btn-primary full-width"
                disabled={busy}
                onClick={handlePayBill}
              >
                {busy ? 'Processing...' : `Mark Paid (${moneyExact(bill.total)})`}
              </button>

              {isManagerOrAdmin && (
                <div className="manager-bill-actions">
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    disabled={busy}
                    onClick={() => setShowRecalc((v) => !v)}
                  >
                    <RefreshCw size={15} />
                    <span>Recalculate with Discount</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    disabled={busy}
                    onClick={handleReopenOrder}
                  >
                    <RotateCcw size={15} />
                    <span>Reopen Order</span>
                  </button>
                </div>
              )}

              {isManagerOrAdmin && showRecalc && (
                <div className="discount-box">
                  <div className="discount-grid">
                    <select
                      value={discountType}
                      onChange={(e) => setDiscountType(e.target.value)}
                    >
                      <option value="percent">Percent (%)</option>
                      <option value="amount">Amount (₹)</option>
                    </select>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      placeholder="0"
                      value={discountValue}
                      onChange={(e) => setDiscountValue(e.target.value)}
                    />
                  </div>
                  <input
                    type="text"
                    placeholder="Discount reason"
                    value={discountReason}
                    onChange={(e) => setDiscountReason(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={busy}
                    onClick={handleRecalculateWithDiscount}
                  >
                    Apply & Recalculate
                  </button>
                </div>
              )}
            </div>
          )}

          {bill && (
            <button
              type="button"
              className="btn btn-outline full-width"
              onClick={() => window.print()}
            >
              <Printer size={16} />
              <span>Print Receipt</span>
            </button>
          )}
        </div>
      </Modal>

      {open &&
        bill &&
        createPortal(
          <div className="print-only" aria-hidden="true">
            <BillView bill={bill} />
          </div>,
          document.body
        )}
    </>
  );
}
