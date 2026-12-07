import { requireAccess } from './access-control.js';
import { Router } from 'express';
import mongoose from 'mongoose';
import { body, param } from 'express-validator';
import { authenticate, asyncHandler, validate } from './middleware.js';
import { User, Customer } from './models.js';
import { Product, Quotation, SalesCustomer } from './sales-models.js';
import { cataloguePrice } from './product-data.js';
import { calculate } from './sales-domain.js';
import { currentSalesPolicy, requiresDiscountApproval } from './sales-policy.js';
import { createQuotationPdf, placeOfSupply } from './quotation-pdf.js';
import template from '../../shared/quotation-template.json' with {type:'json'};
const router=Router();
const fail=(message,status=422)=>Object.assign(new Error(message),{status});
router.use(['/quotations/:id/pdf','/quotation-preview'],authenticate,asyncHandler(async(req,_res,next)=>{
  const user=await User.findOne({_id:req.user.id,active:{$ne:false},deletedAt:null});
  if(!user||!['admin','sales'].includes(user.role))throw fail('Sales access required.',403);
  if(user.role!=='admin'){
    const { SalesRole }=await import('./sales-models.js');const role=await SalesRole.findOne({name:'sales'});
    if(!(role?.permissions||['view','create','edit','export']).includes('export'))throw fail('Export permission required.',403);
  }
  next();
}));
async function output(res,quote){const pdf=await createQuotationPdf(quote);res.set('Content-Type','application/pdf').set('Cache-Control','private, no-store').set('Content-Disposition',`inline; filename="estimate-${String(quote.number||'draft').replace(/[^A-Za-z0-9_-]/g,'')}.pdf"`).send(pdf);}
router.get('/quotations/:id/pdf', requireAccess('sales.quotations'), [param('id').isMongoId(),validate],asyncHandler(async(req,res)=>{
  const quote=await Quotation.findOne({_id:req.params.id,deletedAt:null,...(req.user.role==='sales'?{salesperson:req.user.id}:{})});
  if(!quote)throw fail('Quotation not found.',404);
  if(req.user.role!=='admin'&&quote.approvalRequired&&!quote.approvedBy)throw fail('Admin must approve this discount before the quotation PDF can be generated.',403);
  const value=quote.toObject();
  // Old quotations may predate catalogue-field snapshots. Only fill missing descriptive metadata, never prices.
  const products=await Product.find({_id:{$in:value.items.map(item=>item.product).filter(id=>mongoose.isValidObjectId(id))}}).select('hsn itemCode unit');
  value.items=value.items.map(item=>{const product=products.find(product=>product.id===String(item.product));return {...item,hsn:item.hsn??product?.hsn,itemCode:item.itemCode??product?.itemCode,unit:item.unit??product?.unit};});
  await output(res,value);
}));
router.post('/quotation-preview', requireAccess('sales.quotations', 'edit'), [body('customer').isMongoId(),body('customerType').optional().isIn(['crm','registered']),body('placeOfSupply').optional().isString().trim().isLength({max:120}),body('terms').optional().isString().isLength({max:4000}),body('items').isArray({min:1,max:100}),validate],asyncHandler(async(req,res)=>{
  const Model=req.body.customerType==='registered'?Customer:SalesCustomer;
  const customer=await Model.findOne({_id:req.body.customer,deletedAt:null});if(!customer)throw fail('Select an active customer.');
  const policy=await currentSalesPolicy(),items=[];
  for(const item of req.body.items){
    if(!mongoose.isValidObjectId(item.product))throw fail('Choose an existing catalogue product.');
    const product=await Product.findOne({_id:item.product,active:true});if(!product)throw fail('A selected product is no longer active.');
    items.push({name:product.name,make:product.make,model:product.model,hsn:product.hsn,itemCode:product.itemCode,unit:product.unit,quantity:item.quantity,unitPrice:cataloguePrice(product,item.quantity),tax:product.tax,discount:item.discount,standardDiscount:product.standardDiscount??policy.standardDiscount});
  }
  let totals;try{totals=calculate(items);}catch(error){throw fail(error.message);}
  if(req.user.role!=='admin'&&requiresDiscountApproval(items,policy.standardDiscount))throw fail('This discount requires admin approval. Save the quotation and request approval before generating its PDF.',403);
  await output(res,{number:'DRAFT',createdAt:new Date(),customerSnapshot:customer.toObject(),placeOfSupply:placeOfSupply(customer,req.body.placeOfSupply).label,items:totals.items,terms:req.body.terms||template.terms});
}));
export default router;
