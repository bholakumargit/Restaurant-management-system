import RESTAURANT from '../config/restaurant.js';
import { moneyExact } from '../utils/format.js';
import { clock } from '../utils/time.js';

export default function BillView({ bill, isPreview = false }) {
  if (!bill) return null;

  const items = bill.items || [];
  const statusLabel = isPreview
    ? 'PREVIEW'
    : bill.paymentStatus === 'paid'
      ? `PAID (${String(bill.paymentMethod || '').toUpperCase()})`
      : 'PENDING PAYMENT';

  return (
    <div className="receipt-80mm">
      <div className="receipt-header">
        <strong>{RESTAURANT.name}</strong>
        <div>{RESTAURANT.address}</div>
        <div>Tel: {RESTAURANT.phone}</div>
        <div>GSTIN: {RESTAURANT.gstin}</div>
      </div>

      <div className="receipt-meta">
        <div>
          <span>{bill.billNumber || 'Preview Bill'}</span>
          <span>{clock(bill.paidAt || bill.createdAt || new Date())}</span>
        </div>
        <div>
          <span>Table {bill.tableNumber || '—'}</span>
          <span>{bill.partySize || 1} guests</span>
        </div>
      </div>

      <table className="receipt-table">
        <thead>
          <tr>
            <th>Item</th>
            <th>Qty</th>
            <th>Amt</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, idx) => (
            <tr key={item._id || `${item.name}-${idx}`}>
              <td>{item.name}</td>
              <td>{item.quantity}</td>
              <td>{moneyExact(item.lineTotal ?? item.price * item.quantity)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="receipt-totals">
        <div>
          <span>Subtotal</span>
          <span>{moneyExact(bill.subtotal)}</span>
        </div>
        {Number(bill.discount) > 0 && (
          <div>
            <span>
              Discount{bill.discountReason ? ` (${bill.discountReason})` : ''}
            </span>
            <span>-{moneyExact(bill.discount)}</span>
          </div>
        )}
        <div>
          <span>Food Tax</span>
          <span>{moneyExact(bill.foodTax)}</span>
        </div>
        <div>
          <span>Beverage Tax</span>
          <span>{moneyExact(bill.beverageTax)}</span>
        </div>
        <div>
          <span>Service Charge</span>
          <span>{moneyExact(bill.serviceCharge)}</span>
        </div>
        <div className="receipt-grand-total">
          <strong>Total</strong>
          <strong>{moneyExact(bill.total)}</strong>
        </div>
      </div>

      <div className="receipt-footer">
        <span className={`receipt-status ${bill.paymentStatus === 'paid' ? 'paid' : 'pending'}`}>
          {statusLabel}
        </span>
        <div>Thank you for dining with us!</div>
      </div>
    </div>
  );
}
