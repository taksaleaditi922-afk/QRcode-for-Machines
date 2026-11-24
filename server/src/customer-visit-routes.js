import {Router} from 'express';
import mongoose from 'mongoose';
import {CustomerVisit} from './customer-visit-model.js';
import {SalesCustomer} from './sales-models.js';
import {Customer} from './models.js';
import {AttendanceProfile} from './attendance-models.js';
import {authenticate,allowRoles,asyncHandler} from './middleware.js';
import {distanceMeters} from './attendance-domain.js';
import {dateFilter} from './payment-domain.js';
import ExcelJS from 'exceljs';
const router=Router(),staff=allowRoles('engineer','sales');
router.use(authenticate,allowRoles('admin','service','engineer','sales'));
const fail=(message,status=422)=>{throw Object.assign(new Error(message),{status});};
const own=req=>['engineer','sales'].includes(req.user.role)?{employee:req.user.id,employeeRole:req.user.role}:{};
const uuid=value=>{if(typeof value!=='string'||! /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value))fail('Invalid visit request ID.');return value;};
function evidence(body){const p=body.location,photo=body.photo;if(!p||!Number.isFinite(p.latitude)||!Number.isFinite(p.longitude)||Math.abs(p.latitude)>90||Math.abs(p.longitude)>180)fail('Capture your current GPS location.');if(p.accuracy!==undefined&&(!Number.isFinite(p.accuracy)||p.accuracy<0))fail('Invalid GPS accuracy.');if(!photo||! /^[a-f0-9]{32}\.(jpg|png|webp)$/.test(photo.filename)||photo.url!=='/uploads/'+photo.filename)fail('Take a camera selfie for this punch.');return {location:{latitude:p.latitude,longitude:p.longitude,...(p.accuracy!==undefined?{accuracy:p.accuracy}:{})},photo:{filename:photo.filename,url:photo.url}};}
async function restriction(req,location,snapshot){const profile=await AttendanceProfile.findOne({employee:req.user.id}).lean(),current=profile?.locationRestriction;for(const rule of [snapshot,current])if(rule?.enabled&&distanceMeters(location,{latitude:rule.latitude,longitude:rule.longitude})>rule.radius)fail('You must be at the location assigned by admin to punch in or out.');return current?.enabled?current:null;}
router.get('/context',staff,asyncHandler(async(req,res)=>{res.json({openVisit:await CustomerVisit.findOne({...own(req),active:true}).lean()});}));
router.post('/in',staff,asyncHandler(async(req,res)=>{
 const requestId=uuid(req.body.requestId),existing=await CustomerVisit.findOne({...own(req),requestId});if(existing){if(String(existing.customer)!==req.body.customerId||existing.customerType!==req.body.customerType)fail('This request belongs to another visit.',409);return res.json(existing);}
 if(!['crm','registered'].includes(req.body.customerType)||!mongoose.isValidObjectId(req.body.customerId))fail('Choose an existing customer.');
 const customer=await (req.body.customerType==='crm'?SalesCustomer:Customer).findOne({_id:req.body.customerId,deletedAt:null});if(!customer)fail('Customer not found.',404);
 const {location,photo}=evidence(req.body),locationRestriction=await restriction(req,location);
 try{res.status(201).json(await CustomerVisit.create({...own(req),employeeName:req.user.name,customer:customer._id,customerType:req.body.customerType,customerName:customer.name,customerLocation:customer.location,punchInAt:new Date(),punchInLocation:location,punchInPhoto:photo,locationRestriction,requestId}));}catch(e){if(e.code===11000){const saved=await CustomerVisit.findOne({...own(req),requestId});if(saved)return res.json(saved);fail('Finish your current customer visit before punching in again.',409);}throw e;}
}));
router.post('/:id/out',staff,asyncHandler(async(req,res)=>{
 if(!mongoose.isValidObjectId(req.params.id))fail('Invalid visit ID.');const requestId=uuid(req.body.requestId),visit=await CustomerVisit.findOne({_id:req.params.id,...own(req)});if(!visit)fail('Visit not found.',404);if(!visit.active){if(visit.completionRequestId===requestId)return res.json(visit);fail('This visit is already completed.',409);}
 const {location,photo}=evidence(req.body);await restriction(req,location,visit.locationRestriction);
 const saved=await CustomerVisit.findOneAndUpdate({_id:visit._id,...own(req),active:true},{$set:{active:false,punchOutAt:new Date(),punchOutLocation:location,punchOutPhoto:photo,completionRequestId:requestId}},{new:true});
 if(!saved){const latest=await CustomerVisit.findById(visit._id);if(latest?.completionRequestId===requestId)return res.json(latest);fail('This visit has already been completed.',409);}res.json(saved);
}));
function filters(req){return {...own(req),...dateFilter(req.query,'punchInAt')};}
router.get('/',asyncHandler(async(req,res)=>{const filter=filters(req),page=Math.max(1,parseInt(req.query.page,10)||1);const [items,total]=await Promise.all([CustomerVisit.find(filter).sort({punchInAt:-1,_id:-1}).skip((page-1)*25).limit(25).lean(),CustomerVisit.countDocuments(filter)]);res.json({items,total,page,limit:25});}));
router.get('/export.xlsx',allowRoles('admin','service'),asyncHandler(async(req,res)=>{
 const filter=filters(req);if(await CustomerVisit.countDocuments(filter)>5000)fail('Narrow the date range to export up to 5,000 visits.');const rows=await CustomerVisit.find(filter).sort({punchInAt:-1}).lean(),book=new ExcelJS.Workbook(),sheet=book.addWorksheet('Customer visits');
 sheet.columns=[['Customer','customerName'],['Employee','employeeName'],['Role','employeeRole'],['Punch in (IST)','start'],['Punch out (IST)','end'],['Minutes on site','minutes'],['In latitude','inLat'],['In longitude','inLng'],['Out latitude','outLat'],['Out longitude','outLng'],['In selfie','inPhoto'],['Out selfie','outPhoto']].map(([header,key])=>({header,key,width:26}));
 for(const row of rows)sheet.addRow({...row,start:new Date(row.punchInAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}),end:row.punchOutAt?new Date(row.punchOutAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'On site',minutes:row.punchOutAt?Math.round((row.punchOutAt-row.punchInAt)/60000):'',inLat:row.punchInLocation.latitude,inLng:row.punchInLocation.longitude,outLat:row.punchOutLocation?.latitude,outLng:row.punchOutLocation?.longitude,inPhoto:row.punchInPhoto.url,outPhoto:row.punchOutPhoto?.url});
 sheet.getRow(1).font={bold:true};sheet.views=[{state:'frozen',ySplit:1}];res.set('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').set('Content-Disposition','attachment; filename="customer-visits.xlsx"');await book.xlsx.write(res);res.end();
}));
export default router;
