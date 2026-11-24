import mongoose from 'mongoose';
export const SalesPolicy = mongoose.model('SalesPolicy', new mongoose.Schema({ _id: { type:String, default:'company' }, standardDiscount: { type:Number, min:0, max:100, default:0 }, version: { type:Number, default:1 }, updatedBy: { type:mongoose.Schema.Types.ObjectId, ref:'User' } }, { timestamps:true }));
export async function currentSalesPolicy() { return await SalesPolicy.findById('company') || { standardDiscount:0, version:0 }; }
export const requiresDiscountApproval = (items, standardDiscount) => items.some(item => Number(item.discount) > (Number.isFinite(item.standardDiscount) ? item.standardDiscount : standardDiscount));
