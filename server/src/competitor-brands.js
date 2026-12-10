import mongoose from 'mongoose';
import { Router } from 'express';
import { body, param } from 'express-validator';
import { authenticate, allowRoles, asyncHandler, validate } from './middleware.js';
const schema = new mongoose.Schema({ name: { type: String, required: true, maxlength: 100 }, key: { type: String, required: true, unique: true }, createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' } }, { timestamps: true });
export const CompetitorBrand = mongoose.models.CompetitorBrand || mongoose.model('CompetitorBrand', schema);
export const normalizeBrand = value => String(value || '').normalize('NFKC').trim().replace(/\s+/g, ' ');
export function splitBrands(value) { return [...new Map(String(value || '').split(/[,;\n]+/).map(normalizeBrand).filter(Boolean).map(name => [name.toLocaleLowerCase('en-IN'), name])).values()]; }
export async function registerCustomerBrands(value, actor) {
 for (const name of splitBrands(value)) {
  if (name.length > 100) throw Object.assign(new Error('Each competitor brand must be 100 characters or fewer.'), { status: 422 });
  const key = name.toLocaleLowerCase('en-IN');
  try { await CompetitorBrand.updateOne({ key }, { $setOnInsert: { name, key, createdBy: actor } }, { upsert: true }); }
  catch (error) { if (error.code !== 11000) throw error; }
 }
}
const router = Router();
router.use(authenticate, allowRoles('admin','sales','engineer','service'));
router.get('/', asyncHandler(async (_req,res) => res.json({ items: await CompetitorBrand.find().sort({ name: 1 }).lean() })));
router.post('/', allowRoles('admin'), [body('name').isString().trim().isLength({ min:1,max:100 }),validate], asyncHandler(async (req,res) => {
 const name=normalizeBrand(req.body.name); const key=name.toLocaleLowerCase('en-IN');
 try { res.status(201).json(await CompetitorBrand.create({ name,key,createdBy:req.user.id })); }
 catch(e) { if(e.code===11000)return res.status(409).json({message:'This brand already exists.'}); throw e; }
}));
router.patch('/:id', allowRoles('admin'), [param('id').isMongoId(),body('name').isString().trim().isLength({min:1,max:100}),validate], asyncHandler(async(req,res)=>{
 const name=normalizeBrand(req.body.name); try { const item=await CompetitorBrand.findByIdAndUpdate(req.params.id,{$set:{name,key:name.toLocaleLowerCase('en-IN')}},{new:true,runValidators:true}); if(!item)return res.status(404).json({message:'Brand not found.'});res.json(item); } catch(e){if(e.code===11000)return res.status(409).json({message:'This brand already exists.'});throw e;}
}));
export default router;
