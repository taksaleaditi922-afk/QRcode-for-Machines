import mongoose from 'mongoose';
export async function orderTransactionsAvailable() {
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  return Boolean(hello.setName || hello.msg === 'isdbgrid');
}
export const orderDatabaseMessage = 'Order conversion requires MongoDB Atlas or a MongoDB replica set. Quotation approval creates an order and needs transactions. Customer details and payment approvals remain available.';
