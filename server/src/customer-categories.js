import mongoose from 'mongoose';
import { Router } from 'express';
import { body, param } from 'express-validator';
import { authenticate, allowRoles, asyncHandler, validate } from './middleware.js';
const schema = new mongoose.Schema({ name: { type: String, required: true, maxlength: 100 }, key: { type: String, required: true }, parent: { type: mongoose.Schema.Types.ObjectId, ref: 'CustomerCategory', default: null }, createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' } }, { timestamps: true });
schema.index({ parent: 1, key: 1 }, { unique: true });
export const CustomerCategory = mongoose.models.CustomerCategory || mongoose.model('CustomerCategory', schema);
const fail = (message, status = 422) => Object.assign(new Error(message), { status });
export const classificationFields = ['category', 'subCategory', 'gstin', 'email', 'shippingAddress', 'contactPerson', 'userName', 'userMobile'];
export function categorySchemaFields() { return { contactPerson: String, userName: String, userMobile: String, openingBalance: { type: Number, default: 0 }, openingBalanceDate: String, grade: { type: String, enum: ['A', 'B', 'C'], default: 'B' }, category: { type: mongoose.Schema.Types.ObjectId, ref: 'CustomerCategory', default: null }, subCategory: { type: mongoose.Schema.Types.ObjectId, ref: 'CustomerCategory', default: null }, gstin: String, shippingAddress: String }; }
export async function resolveClassification(input, previous = {}) {
  const result = {};
  if (input.category === undefined && input.subCategory === undefined) return result;
  const category = input.category === undefined ? previous.category : input.category;
  const sub = input.subCategory === undefined ? (String(category || '') === String(previous.category || '') ? previous.subCategory : null) : input.subCategory;
  if (!category) { if (sub) throw fail('Select a category before its subcategory.'); return { category: null, subCategory: null }; }
  if (!mongoose.isValidObjectId(category)) throw fail('Choose a valid category.');
  if (!await CustomerCategory.exists({ _id: category, parent: null })) throw fail('Category no longer exists. Refresh and select another.');
  if (sub && (!mongoose.isValidObjectId(sub) || !await CustomerCategory.exists({ _id: sub, parent: category }))) throw fail('The subcategory must belong to the selected category.');
  return { category, subCategory: sub || null };
}
const router = Router();
router.use(authenticate, allowRoles('admin', 'sales', 'engineer', 'service'));
router.get('/', asyncHandler(async (_req, res) => res.json({ items: await CustomerCategory.find().sort({ name: 1 }) })));
router.post('/', allowRoles('admin'), [body('name').isString().trim().isLength({ min: 1, max: 100 }), body('parent').optional({ nullable: true }).isMongoId(), validate], asyncHandler(async (req, res) => {
  const parent = req.body.parent || null;
  if (parent && !await CustomerCategory.exists({ _id: parent, parent: null })) throw fail('Select an existing top-level category.');
  try { const record = await CustomerCategory.create({ name: req.body.name, key: req.body.name.toLowerCase(), parent, createdBy: req.user.id }); res.status(201).json(record); }
  catch (e) { if (e.code === 11000) throw fail('This name already exists in the selected group.', 409); throw e; }
}));
router.patch('/:id', allowRoles('admin'), [param('id').isMongoId(), body('name').isString().trim().isLength({ min: 1, max: 100 }), validate], asyncHandler(async (req, res) => {
  try { const item = await CustomerCategory.findByIdAndUpdate(req.params.id, { $set: { name: req.body.name, key: req.body.name.toLowerCase() } }, { new: true, runValidators: true }); if (!item) throw fail('Category not found.', 404); res.json(item); }
  catch (e) { if (e.code === 11000) throw fail('This name already exists in the selected group.', 409); throw e; }
}));
export default router;
