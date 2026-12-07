import { Payment, PaymentSale } from './payment-models.js';

export async function installationBalance(machine, customer) {
  const customerId = machine.salesCustomer || machine.registeredCustomer || customer?._id;
  if (!customerId) return null;
  const sales = await PaymentSale.find({ customerId, customerType: machine.salesCustomer ? 'crm' : 'registered' }).select('totalAmount').lean();
  if (!sales.length) return null;
  const payments = await Payment.find({ saleId: { $in: sales.map(sale => sale._id) }, status: { $in: ['confirmed', 'refunded'] } }).select('saleId amount refunds').lean();
  const paid = new Map();
  for (const payment of payments) {
    const key = String(payment.saleId);
    const net = payment.amount - (payment.refunds || []).reduce((sum, refund) => sum + refund.amount, 0);
    paid.set(key, (paid.get(key) || 0) + net);
  }
  return sales.reduce((sum, sale) => sum + Math.max(0, sale.totalAmount - (paid.get(String(sale._id)) || 0)), 0);
}
