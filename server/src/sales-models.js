import { categorySchemaFields } from './customer-categories.js';
import { quotationApprovalStatus } from './sales-domain.js';
import { customerLocation } from './customer-location.js';
import { customerChangeSchema } from './customer-history.js';
import { privateText, privateJson } from './sales-privacy.js';
import mongoose from 'mongoose';
const { Schema, model } = mongoose;
const ref = (name) => ({ type: Schema.Types.ObjectId, ref: name });
const crmSchema = new Schema({ deletedAt: { type: Date, default: null, index: true }, deletedBy: { type: Schema.Types.ObjectId, ref: 'User' }, deletedByName: String, lastEditedBy: String, lastEditedAt: Date, changeHistory: [customerChangeSchema], name: { ...privateText, required: true }, mobile: { ...privateText, required: true }, address: { ...privateText, required: true }, city: privateText, state: privateText, district: privateText, pinCode: privateText, ownerName: privateText, ownerMobile: privateText, managerSameAsOwner: { type: Boolean, default: false }, managerName: privateText, managerMobile: privateText, source: { type: String, enum: ['Visit', 'Phone'], default: 'Visit' }, location: { latitude: Number, longitude: Number }, grade: { type: String, enum: ['A', 'B', 'C'], default: 'B' }, creditDays: { type: Number, default: 0 }, creditLimit: { type: Number, default: 0 }, competitorBrands: String, machinePhoto: { filename: String, url: String }, createdBy: ref('User'), createdByName: String, version: { type: Number, default: 1 } }, { timestamps: true });
const purchaseSchema = new Schema({ product: { ...ref('Product'), required: true }, productName: { type: String, required: true, maxlength: 200 }, make: { type: String, maxlength: 200 }, model: { type: String, maxlength: 200 }, purchaseDate: { type: Date, required: true }, quantity: { type: Number, required: true, min: 1, max: 100000, validate: Number.isInteger }, serialNumber: { type: String, maxlength: 200 }, modelNumber: { type: String, maxlength: 200 }, manufacturingDate: Date, installationDate: Date, coverageStatus: { type: String, enum: ['Warranty', 'AMC', 'Out of Warranty'], default: 'Warranty' }, warrantyEndDate: Date, warrantyExpiryDate: { type: String, select: false }, createdBy: ref('User'), createdAt: { type: Date, default: Date.now } });
crmSchema.add({ contacts: { ...privateJson, default: [] } });
crmSchema.add({ purchaseHistory: { type: [purchaseSchema], default: [] } });
crmSchema.add({ ...categorySchemaFields(), email: String });
crmSchema.plugin(customerLocation);
crmSchema.set('toJSON', { getters: true }); crmSchema.set('toObject', { getters: true });
const productSchema = new Schema({ name: { type: String, required: true }, make: { type: String, default: '' }, model: { type: String, default: '' }, specifications: String, price: { type: Number, min: 0, required: true }, tax: { type: Number, min: 0, max: 100, default: 18 }, stock: { type: Number, min: 0, required: true }, active: { type: Boolean, default: true } }, { timestamps: true });
productSchema.add({ itemType: { type: String, enum: ['product', 'service'], default: 'product' }, hsn: String, itemCode: String, unit: { type: String, default: 'NOS' }, secondaryUnit: String, conversionFactor: { type: Number, default: 1 }, salePrice: Number, salePriceIncludesTax: { type: Boolean, default: false }, mrp: Number, discount: { type: Number, default: 0 }, discountType: { type: String, enum: ['percentage', 'amount'], default: 'percentage' }, wholesalePrice: Number, wholesalePriceIncludesTax: Boolean, minWholesaleQty: Number, purchasePrice: Number, purchasePriceIncludesTax: Boolean, stockValuePrice: Number, stockAsOf: String, minStock: Number, stockLocation: String, batch: String, image: { filename: String, url: String } });
productSchema.add({ standardDiscount: {type:Number,min:0,max:100,default:null}, category:{type:Schema.Types.ObjectId,ref:'ProductCategory',default:null},subCategory:{type:Schema.Types.ObjectId,ref:'ProductCategory',default:null} });
const resourceAsset = new Schema({ file: String, name: String, type: String, validUntil: String }, { _id: false });
productSchema.add({ warrantyMonths: Number, manufacturingDate: String, preInstallationChecklist: [String], packingList: [String], diagram: resourceAsset, video: resourceAsset, videoUrl: String, documents: [resourceAsset] });
productSchema.index({ name: 'text', make: 'text', model: 'text' });
const quoteSchema = new Schema({ deletedAt: { type: Date, default: null }, deletedBy: ref('User'), createdByRole: { type: String, enum: ['admin', 'sales'] }, number: { type: String, unique: true }, clientId: { type: String, required: true }, salesperson: ref('User'), salespersonSnapshot: privateJson, customer: { type: Schema.Types.ObjectId, refPath: 'customerModel' }, customerType: { type: String, enum: ['crm', 'registered'], default: 'crm' }, customerModel: { type: String, enum: ['SalesCustomer', 'Customer'], default: 'SalesCustomer' }, customerSnapshot: privateJson, items: [Schema.Types.Mixed], totals: Schema.Types.Mixed, validUntil: Date, terms: String, status: { type: String, enum: ['Draft', 'Sent', 'Accepted', 'Converted to Order', 'Rejected', 'Expired'], default: 'Draft' }, approvedBy: ref('User'), version: { type: Number, default: 1 } }, { timestamps: true });
quoteSchema.add({ extendedWarranty: Boolean, placeOfSupply: String, approvalRequired: { type: Boolean, default: false }, standardDiscount: { type:Number, default:0 }, discountPolicyVersion: Number });
quoteSchema.virtual('approvalStatus').get(function () { return quotationApprovalStatus(this); });
quoteSchema.set('toJSON', { getters: true }); quoteSchema.set('toObject', { getters: true });
quoteSchema.index({ salesperson: 1, clientId: 1 }, { unique: true });
const orderSchema = new Schema({ number: String, quotation: { ...ref('Quotation'), unique: true }, customer: { type: Schema.Types.ObjectId, refPath: 'customerModel' }, customerType: { type: String, enum: ['crm', 'registered'], default: 'crm' }, customerModel: { type: String, enum: ['SalesCustomer', 'Customer'], default: 'SalesCustomer' }, salesperson: ref('User'), machines: [ref('Machine')], total: Number, status: { type: String, default: 'Awaiting installation' } }, { timestamps: true });
orderSchema.add({
  extendedWarranty: Boolean,
  engineer: ref('Engineer'),
  assignedBy: ref('User'),
  assignedAt: Date,
  installationStatus: { type: String, enum: ['Unassigned', 'Assigned', 'In progress', 'Installed'], default: 'Unassigned' }
});
orderSchema.index({ engineer: 1, installationStatus: 1, createdAt: -1 });
export const SalesCustomer = model('SalesCustomer', crmSchema);
export const Product = model('Product', productSchema);
export const Quotation = model('Quotation', quoteSchema);
export const SalesOrder = model('SalesOrder', orderSchema);
export const SalesAudit = model('SalesAudit', new Schema({ entity: String, entityId: String, actor: ref('User'), action: String, before: privateJson, after: privateJson }, { timestamps: true }));
export const SalesRole = model('SalesRole', new Schema({ name: { type: String, unique: true }, permissions: [String] }));
