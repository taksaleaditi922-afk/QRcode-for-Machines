import { serviceFilter, selectedFilter, exportReportWorkbook } from './report-exports.js';
import { addServiceTemplateSheet } from './service-report-template.js';
import { Router } from 'express';
import mongoose from 'mongoose';
import ExcelJS from 'exceljs';
import { Ticket } from './models.js';
import { authenticate, allowRoles, asyncHandler } from './middleware.js';
import { dateFilter } from './payment-domain.js';
import { attachTicketCustomers, ticketProductText } from './ticket-products.js';
const router=Router();
router.use(authenticate,allowRoles('admin','service'));
const fail=message=>Object.assign(new Error(message),{status:422});
function filters(query){
 const result={'serviceReport.submittedAt':{$exists:true,...(dateFilter(query,'serviceReport.submittedAt')['serviceReport.submittedAt']||{})}};
 if(query.reportType){if(!['Service','Installation'].includes(query.reportType))throw fail('Choose a valid report type.');result['serviceReport.reportType']=query.reportType;}
 if(query.engineer){if(!mongoose.isValidObjectId(query.engineer))throw fail('Choose a valid engineer.');result.assignedEngineer=new mongoose.Types.ObjectId(query.engineer);}
 return result;
}
async function records(filter,skip=0,limit=50){const rows=await Ticket.find(filter).populate('machine','machineCode productType serialNumber model').populate('customer','name mobile').populate('assignedEngineer','name').sort({'serviceReport.submittedAt':-1,_id:-1}).skip(skip).limit(limit).lean();await attachTicketCustomers(rows);return rows;}
router.get('/',asyncHandler(async(req,res)=>{
 const filter=await serviceFilter(req.query),page=Math.max(1,parseInt(req.query.page,10)||1);
 const [items,total,types]=await Promise.all([records(filter,(page-1)*25,25),Ticket.countDocuments(filter),Ticket.aggregate([{$match:filter},{$group:{_id:'$serviceReport.reportType',count:{$sum:1}}}])]);
 res.json({items,total,page,limit:25,summary:{service:types.find(row=>row._id==='Service')?.count||0,installation:types.find(row=>row._id==='Installation')?.count||0}});
}));
router.get('/export.xlsx',asyncHandler(async(req,res)=>{
 const filter=selectedFilter(await serviceFilter(req.query),req.query);
 await exportReportWorkbook(req,res,'service',filter);
}));

export default router;
