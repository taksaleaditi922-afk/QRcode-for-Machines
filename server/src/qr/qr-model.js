import mongoose from 'mongoose';
const { Schema, model } = mongoose;
const audit = new Schema({ action: { type: String, enum: ['generated', 'linked', 'unlinked', 'reassigned', 'deactivated'] }, actorId: Schema.Types.ObjectId, actorRole: String, actorName: String, fromCustomer: String, toCustomer: String, reason: String, requestId: String, requestHash: String, at: { type: Date, default: Date.now } }, { _id: false });
const schema = new Schema({
  code: { type: String, required: true, unique: true, immutable: true },
  batchId: { type: String, required: true, index: true },
  status: { type: String, enum: ['unassigned', 'assigned', 'deactivated'], default: 'unassigned', index: true },
  customerId: { type: Schema.Types.ObjectId, default: null },
  customerType: { type: String, enum: ['crm', 'registered', null], default: null },
  customerKey: { type: String, default: null },
  assignedBy: { type: Schema.Types.ObjectId, default: null }, assignedRole: String, assignedAt: { type: Date, default: null },
  installationLocation: { type: { type: String, enum: ['Point'] }, coordinates: [Number], accuracy: Number, capturedAt: Date },
  version: { type: Number, default: 0 }, audit: [audit]
}, { timestamps: true });
schema.index({ customerKey: 1 }, { unique: true, partialFilterExpression: { status: 'assigned', customerKey: { $type: 'string' } } });
export const QrCode = model('QrCode', schema);
