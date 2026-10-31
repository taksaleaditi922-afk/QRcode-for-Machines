import { Schema } from 'mongoose';
import { privateJson } from './sales-privacy.js';
export const customerChangeSchema = new Schema({ actor: { type: Schema.Types.ObjectId, ref: 'User' }, actorName: String, at: { type: Date, default: Date.now }, changes: privateJson }, { _id: false, toJSON: { getters: true }, toObject: { getters: true } });
export function customerChange(before, values, user) {
  const changes = Object.fromEntries(Object.entries(values).filter(([key, value]) => JSON.stringify(before[key] ?? '') !== JSON.stringify(value ?? '')).map(([key, value]) => [key, { before: before[key] ?? null, after: value }]));
  return { actor: user._id, actorName: user.name, at: new Date(), changes };
}
