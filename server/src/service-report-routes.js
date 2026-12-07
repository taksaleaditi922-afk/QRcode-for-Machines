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
 const filter=filters(req.query),page=Math.max(1,parseInt(req.query.page,10)||1);
 const [items,total,types]=await Promise.all([records(filter,(page-1)*25,25),Ticket.countDocuments(filter),Ticket.aggregate([{$match:filter},{$group:{_id:'$serviceReport.reportType',count:{$sum:1}}}])]);
 res.json({items,total,page,limit:25,summary:{service:types.find(row=>row._id==='Service')?.count||0,installation:types.find(row=>row._id==='Installation')?.count||0}});
}));
router.get('/export.xlsx',asyncHandler(async(req,res)=>{
 const filter=filters(req.query);if(await Ticket.countDocuments(filter)>5000)throw fail('Narrow the date range to export up to 5,000 reports.');
 const rows=await records(filter,0,5000),book=new ExcelJS.Workbook(),sheet=book.addWorksheet('Service reports');
 const columns=[['Submitted (IST)','submitted',24],['Ticket','ticket',24],['Customer','customer',30],['Engineer','engineer',24],['Type','type',16],['Status','status',18],['Product','product',28],['Serial number','serial',28],['Model','model',24],['Nature of issue','issue',24],['Report','report',70],['State','state',24],['District','district',24],['City','city',24],['PIN code','pin',14],['Latitude','latitude',16],['Longitude','longitude',16],['Selfie','selfie',55]];
 sheet.columns=columns.map(([header,key,width])=>({header,key,width}));sheet.views=[{state:'frozen',ySplit:1}];
 for(const row of rows){const report=row.serviceReport;sheet.addRow({submitted:new Date(report.submittedAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}),ticket:row.ticketNumber,customer:row.customer?.name,engineer:report.submittedByName||row.assignedEngineer?.name,type:report.reportType,status:row.status,product:ticketProductText(row,'productName'),serial:ticketProductText(row,'productNumber'),model:ticketProductText(row,'model'),issue:row.issueCategory,report:report.reportText,state:report.state,district:report.district,city:report.city,pin:report.pinCode,latitude:report.location?.latitude,longitude:report.location?.longitude,selfie:report.attendancePhoto?.url});}
 sheet.getRow(1).font={bold:true};sheet.autoFilter={from:'A1',to:'R1'};
 addServiceTemplateSheet(book, rows);
 res.set('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').set('Content-Disposition','attachment; filename="service-reports.xlsx"');await book.xlsx.write(res);res.end();
}));
export default router;
