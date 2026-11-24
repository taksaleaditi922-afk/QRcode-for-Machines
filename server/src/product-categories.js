import mongoose from 'mongoose';
import { Router } from 'express';
import { body, param } from 'express-validator';
import { authenticate, allowRoles, asyncHandler, validate } from './middleware.js';
const schema = new mongoose.Schema({ name: {type:String,required:true,trim:true,maxlength:100}, key:{type:String,required:true}, parent:{type:mongoose.Schema.Types.ObjectId,ref:'ProductCategory',default:null}, createdBy:{type:mongoose.Schema.Types.ObjectId,ref:'User'} },{timestamps:true});
schema.index({parent:1,key:1},{unique:true});
export const ProductCategory=mongoose.model('ProductCategory',schema);
const fail=(message,status=422)=>Object.assign(new Error(message),{status});
export async function productClassification(input, previous={}) {
  if(input.category===undefined && input.subCategory===undefined)return {};
  const category=input.category===undefined?previous.category:input.category;
  const sub=input.subCategory===undefined?(String(category||'')===String(previous.category||'')?previous.subCategory:null):input.subCategory;
  if(!category){if(sub)throw fail('Choose a product category first.');return {category:null,subCategory:null};}
  if(!mongoose.isValidObjectId(category)||!await ProductCategory.exists({_id:category,parent:null}))throw fail('Choose an existing product category.');
  if(sub&&(!mongoose.isValidObjectId(sub)||!await ProductCategory.exists({_id:sub,parent:category})))throw fail('Choose a subcategory from the selected product category.');
  return {category,subCategory:sub||null};
}
const router=Router();
router.use(authenticate,allowRoles('admin','sales','service','engineer'));
router.get('/',asyncHandler(async(_req,res)=>res.json({items:await ProductCategory.find().sort({name:1})})));
router.post('/',allowRoles('admin'),[body('name').isString().trim().isLength({min:1,max:100}),body('parent').optional({nullable:true}).isMongoId(),validate],asyncHandler(async(req,res)=>{
  const parent=req.body.parent||null;
  if(parent&&!await ProductCategory.exists({_id:parent,parent:null}))throw fail('Choose an existing top-level product category.');
  try{res.status(201).json(await ProductCategory.create({name:req.body.name,key:req.body.name.toLowerCase(),parent,createdBy:req.user.id}));}catch(error){if(error.code===11000)throw fail('This product category already exists in the selected group.',409);throw error;}
}));
router.patch('/:id',allowRoles('admin'),[param('id').isMongoId(),body('name').isString().trim().isLength({min:1,max:100}),validate],asyncHandler(async(req,res)=>{
  try{const record=await ProductCategory.findByIdAndUpdate(req.params.id,{$set:{name:req.body.name,key:req.body.name.toLowerCase()}},{new:true,runValidators:true});if(!record)throw fail('Product category not found.',404);res.json(record);}catch(error){if(error.code===11000)throw fail('This product category already exists in the selected group.',409);throw error;}
}));
export default router;
