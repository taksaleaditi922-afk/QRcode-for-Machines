import { Customer } from './models.js';
import { SalesCustomer } from './sales-models.js';
import { customerChange } from './customer-history.js';
export async function deleteCustomer({ type, id, version, actor }) {
  const Model = type === 'crm' ? SalesCustomer : Customer;
  const original = await Model.findOne({ _id: id, deletedAt: null });
  if (!original) throw Object.assign(new Error('Customer not found or already deleted.'), { status: 404 });
  const versionKey = type === 'crm' ? 'version' : '__v';
  const expectedVersion = version ?? original[versionKey] ?? 0;
  const deletedAt = new Date();
  const history = customerChange(original.toObject(), { deletedAt: deletedAt.toISOString() }, actor);
  const updated = await Model.findOneAndUpdate({ _id: id, deletedAt: null, [versionKey]: expectedVersion }, { $set: { deletedAt, deletedBy: actor._id, deletedByName: actor.name, lastEditedBy: actor.name, lastEditedAt: deletedAt }, $inc: { [versionKey]: 1 }, $push: { changeHistory: history } }, { new: true });
  if (!updated) throw Object.assign(new Error('Customer changed. Refresh before deleting.'), { status: 409 });
  return { message: 'Customer deleted. Linked machine, service and financial history has been retained.' };
}
