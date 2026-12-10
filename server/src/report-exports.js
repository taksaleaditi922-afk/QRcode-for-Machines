import { SalesCustomer } from './sales-models.js';
﻿import ExcelJS from 'exceljs';
import mongoose from 'mongoose';
import { Installation, Ticket, Engineer, Machine, Customer } from './models.js';
import { attachTicketCustomers } from './ticket-products.js';
import { dateFilter } from './payment-domain.js';
import { config } from './config.js';
const fail = (message, status = 422) => Object.assign(new Error(message), { status });
const escape = text => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const text = value => value == null || value === '' ? '-' : typeof value === 'boolean' ? (value ? 'Yes' : 'No') : typeof value === 'number' ? value : String(value);
const date = value => { if (!value) return '-'; const d = new Date(value); return Number.isNaN(d.getTime()) ? text(value) : new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',day:'2-digit',month:'2-digit',year:'numeric'}).format(d).replaceAll('/','-'); };
const dateTime = value => value ? `${date(value)} ${new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(value))} IST` : '-';
const reference = item => 'INS-' + String(item._id).slice(-8).toUpperCase();
const base = () => config.publicUrl.replace(/\/$/,'');
function hyperlink(path, label='Open') { if(!path)return '-'; const url=/^https?:\/\//i.test(path)?path:base()+path; return { text:label, hyperlink:url }; }
const fields = [
 ['report','Report number'],['status','Status'],['reportType','Report type'],['submitted','Submitted (IST)'],['created','Created (IST)'],['updated','Updated (IST)'],
 ['customer','Customer name'],['mobile','Customer phone'],['site','Site address'],['city','City'],['district','District'],['state','State'],['pin','PIN code'],['latitude','Latitude'],['longitude','Longitude'],
 ['charges','Service charges'],['balance','Pending balance'],['operator','Operator name'],['operatorPhone','Operator phone'],['requestLat','Request latitude'],['requestLng','Request longitude'],['requestTime','Request location captured (IST)'],['owner','Owner name'],['ownerPhone','Owner phone'],['manager','Manager name'],['managerPhone','Manager phone'],['sameOwner','Manager same as owner'],['mechanic','Mechanic name'],['mechanicPhone','Mechanic phone'],
 ['product','Product'],['machineCode','Machine code'],['serial','Serial number'],['model','Model'],['invoice','Invoice number'],['invoiceDate','Invoice date'],['purchaseDate','Purchase date'],['manufacturingDate','Manufacturing date'],['installationDate','Installation date'],['warranty','Warranty / coverage'],['warrantyExpiry','Warranty expiry'],['extended','Extended warranty'],['extendedSource','Extended warranty source'],
 ['engineer','Engineer name'],['engineerPhone','Engineer phone'],['training','Training recipient'],['trainingPhone','Training recipient phone'],['reportText','Report / work notes'],['diagnosis','Diagnosis'],['workDone','Work carried out'],['partsUsed','Parts used'],['followUp','Follow-up'],['outcome','Outcome'],['engineerRemark','Engineer remarks'],['customerRemark','Customer remarks / feedback'],['notes','Commissioning notes'],
 ['certificateDate','Certificate date'],['commissioningTime','Commissioning time (IST)'],['partNumber','Part number'],['fabrication','Manufacturing / fabrication number'],['software','Software version'],['phase','Phase'],['supply','Supply voltage'],['neutral','Neutral to earth voltage'],['phaseEarth','Phase to earth voltage'],['ups','UPS installed'],['trainingGiven','Training given'],['faq','Questions explained'],['maintenance','Maintenance explained to'],['manuals','Manuals handed to'],['signer','Customer signer'],
 ['visitType','Visit type'],['otherVisit','Other visit details'],['customerType','Customer type'],['receivedDate','Call received date'],['receivedTime','Call received time (IST)'],['attendedDate','Attended date'],['attendedTime','Attended time (IST)'],['completedDate','Completed date'],['completedTime','Completed time (IST)'],['problem','Problem reported'],['issue','Issue category'],['errorCode','Error code'],['priority','Priority'],['callStatus','Call status'],['resolution','Resolution notes'],
 ['installationPhoto','Installation photo'],['selfie','Attendance photo'],['invoiceCopy','Invoice copy'],['certificate','Certificate hardcopy'],['proof','Extended warranty proof'],['engineerSignature','Engineer signature'],['customerSignature','Customer signature'],['stamp','Customer stamp'],['complaintVideo','Complaint video']
];
export async function installationFilter(query) {
 const filter = dateFilter(query,'installationDate'); const terms=[];
 if(query.search){const re=new RegExp(escape(query.search.trim()),'i');const ids=await Machine.distinct('_id',{machineCode:re});terms.push({$or:[{customerName:re},{serialNumber:re},{engineerName:re},{machine:{$in:ids}}]});}
 for(const [key,field] of [['customer','customerName'],['engineer','engineerName'],['product','productType']])if(query[key])terms.push({[field]:new RegExp(escape(query[key].trim()),'i')});
 if(query.status){const ids=await Machine.distinct('_id',{status:String(query.status)});terms.push({machine:{$in:ids}});}
 if(terms.length)filter.$and=terms;
 return filter;
}
export async function serviceFilter(query) {
 const filter={'serviceReport.submittedAt':{$exists:true,...(dateFilter(query,'serviceReport.submittedAt')['serviceReport.submittedAt']||{})}};
 if(query.reportType){if(!['Service','Installation'].includes(query.reportType))throw fail('Choose a valid report type.');filter['serviceReport.reportType']=query.reportType;}
 if(query.status)filter.status=String(query.status);
 const and=[];
 for(const [key,paths] of [['search',['ticketNumber','description','issueCategory','serviceReport.template.customerName','serviceReport.template.product','serviceReport.submittedByName']],['customer',['serviceReport.template.customerName']],['engineer',['serviceReport.submittedByName']],['product',['machineType','affectedProducts.productName','serviceReport.template.product']]]) if(query[key]) {
  const re=new RegExp(escape(query[key].trim()),'i'); const alternatives=paths.map(path=>({[path]:re}));
  if(key==='search'||key==='customer') {
   const [crm,registered]=await Promise.all([SalesCustomer.find({}).select('name'),Customer.find({}).select('name').lean()]);
   alternatives.push({salesCustomer:{$in:crm.filter(item=>re.test(item.name||'')).map(item=>item._id)}},{customer:{$in:registered.filter(item=>re.test(item.name||'')).map(item=>item._id)}});
  }
  if(key==='search'||key==='engineer') alternatives.push({assignedEngineer:{$in:await Engineer.distinct('_id',{name:re})}});
  if(key==='search'||key==='product') alternatives.push({machine:{$in:await Machine.distinct('_id',{$or:[{productType:re},{model:re},{serialNumber:re}]})}});
  and.push({$or:alternatives});
 }
 if(and.length)filter.$and=and;return filter;
}
export function selectedFilter(filter, query) {
 if(query.ids===undefined && query.installationId===undefined)return filter;
 const raw=query.installationId || query.ids;if(typeof raw!=='string'||!raw.trim())throw fail('Select at least one report.');
 const ids=[...new Set(raw.split(','))];if(ids.length>500||ids.some(id=>!/^[a-f\d]{24}$/i.test(id)))throw fail('Select up to 500 valid reports.');
 return {...filter,_id:{$in:ids.map(id=>new mongoose.Types.ObjectId(id))}};
}
function columns(sheet, defs) { sheet.columns=defs.map(([key,header])=>({key,header,width:Math.min(48,Math.max(18,header.length+5))}));sheet.autoFilter={from:{row:1,column:1},to:{row:1,column:defs.length}}; const head=sheet.getRow(1);head.font={bold:true,color:{argb:'FFFFFFFF'}};head.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF145C4A'}};head.alignment={vertical:'middle',wrapText:true};head.height=28;head.commit(); }
function writeRow(sheet, values) { const row=sheet.addRow(Object.fromEntries(sheet.columns.map(column=>{const key=column.key,value=values[key];return [key,typeof value==='object'&&value?.hyperlink?value:text(value)];})));row.alignment={vertical:'top',wrapText:true};row.commit(); }
export async function exportReportWorkbook(req,res,type,filter) {
 const isInstall=type==='installations', admin=req.user.role==='admin';
 const filename=`${isInstall?'Installation':'Service'}_Reports_${date(new Date())}.xlsx`;
 res.set('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').set('Content-Disposition',`attachment; filename="${filename}"`);
 try {
 const book=new ExcelJS.stream.xlsx.WorkbookWriter({stream:res,useStyles:true,useSharedStrings:false});
 const sheet=book.addWorksheet(isInstall?'Installation Reports':'Service Reports',{views:[{state:'frozen',ySplit:1}]}), repeat=book.addWorksheet('Report items',{views:[{state:'frozen',ySplit:1}]}), evidence=book.addWorksheet('Evidence',{views:[{state:'frozen',ySplit:1}]});
 const legacy = book.addWorksheet(isInstall ? 'Commissioning Certificates' : 'Service Report Details', {views:[{state:'frozen',ySplit:1}]});
 const legacyFields = isInstall ? [
 ['report','Certificate reference'],['machineCode','Machine code'],['customer','Customer'],['site','Installation address'],['product','Machine name'],['partNumber','Part number'],['serial','Serial number'],['fabrication','MFD number'],['model','Model'],['software','Software version'],['invoice','Invoice number'],['invoiceDate','Invoice date'],['certificateDate','Certificate date'],['installationDate','Installation date'],['commissioningTime','Commissioning time (IST)'],['phase','Power phase'],['supply','Supply voltage (V)'],['neutral','Neutral to earth (V)'],['phaseEarth','Phase to earth (V)'],['ups','UPS / CVT installed'],['engineer','Installed by'],['trainingGiven','Training given'],['training','Training recipient'],['faq','Questions explained'],['maintenance','Maintenance explained to'],['manuals','Manuals handed over to'],['signer','Customer signer'],['engineerSignature','Engineer signature'],['customerSignature','Customer signature'],['stamp','Customer seal'],['engineerRemark','Engineer remarks'],['customerRemark','Customer remarks'],['notes','Commissioning notes']
 ] : [
 ['report','Service Ticket No.'],['product','Product'],['customer','Customer Name'],['site','Address'],['mobile','Phone'],['customerType','Customer Type'],['warranty','Customer Under'],['visitType','Visit Type'],['otherVisit','Other Visit Details'],['installationDate','Installation Date'],['receivedDate','Call Received Date'],['receivedTime','Call Received Time (IST)'],['attendedDate','Attended Date'],['attendedTime','Attended Time (IST)'],['completedDate','Call Completed Date'],['completedTime','Call Completed Time (IST)'],['model','Model'],['serial','Serial No.'],['fabrication','Fab No.'],['manufacturingDate','MFD'],['phase','Power Phase'],['supply','Supply Voltage (V)'],['neutral','Neutral to Earth (V)'],['problem','Problem Reported'],['diagnosis','Problem Diagnosed'],['workDone','Action Taken'],['customerRemark','Customer Remarks'],['callStatus','Call Status'],['partsUsed','Parts Used'],['followUp','Next Steps / Follow-up'],['customerSignature','Customer Signature'],['stamp','Customer Stamp'],['engineerSignature','Service Engineer Signature'],['engineer','Engineer']
 ];
 const orderedFields = isInstall ? fields : [['submitted','Submitted (IST)'],['report','Ticket'],['customer','Customer'],['engineer','Engineer'],['reportType','Type'],['status','Status'],['product','Product'],['serial','Serial number'],['model','Model'],['issue','Nature of issue'],['reportText','Report'],...fields.filter(([key])=>!['submitted','report','customer','engineer','reportType','status','product','serial','model','issue','reportText'].includes(key))];
 columns(sheet,orderedFields);columns(legacy,legacyFields);columns(repeat,[['report','Report number'],['kind','Item type'],['name','Item / description'],['value','Value'],['model','Model'],['serial','Serial number']]);columns(evidence,[['report','Report number'],['type','Evidence type'],['link','Link']]);
 const Model=isInstall?Installation:Ticket;let skip=0;
 while(true){
  let q=Model.find(filter).sort({_id:1}).skip(skip).limit(100).populate('machine','machineCode productType model modelNumber serialNumber purchaseDate manufacturingDate installationDate invoiceNumber invoiceDate coverageStatus warrantyExpiryDate extendedWarranty');
  if(isInstall){q=q.populate('engineer','name mobile');if(admin)q=q.select('+commissioningCertificate +extendedWarrantyProof');}
  else q=q.populate('customer','name mobile address').populate('assignedEngineer','name mobile').populate('serviceReport.submittedBy','name mobile').select('+complaintVideo');
  const rows=await q.lean();if(!rows.length)break;if(!isInstall)await attachTicketCustomers(rows);
  for(const item of rows){
   const r=item.serviceReport||{}, c=isInstall?item.commissioningCertificate||{}:r.template||{}, m=item.machine||{}, e=isInstall?item.engineer:item.assignedEngineer, ref=isInstall?reference(item):item.ticketNumber;
   const signatureLink = (kind, signature) => signature?.length ? hyperlink(`/report-evidence/${isInstall?'installation':'service'}/${item._id}/${kind}`,'View signature') : '-';
   const imageLink=(url,label)=>hyperlink(url,label); const files=isInstall?item.photos||[]:item.photos||[];
   const row={report:ref,status:isInstall?m.status:item.status,reportType:r.reportType|| (isInstall?'Installation':''),submitted:dateTime(r.submittedAt),created:dateTime(item.createdAt),updated:dateTime(item.updatedAt),customer:isInstall?item.customerName:(c.customerName||item.customer?.name),mobile:isInstall?item.customerMobile:(c.phone||item.customer?.mobile),site:isInstall?item.siteAddress:(c.address||r.siteAddress||item.serviceAddress||item.customer?.address),city:r.city,district:r.district,state:r.state,pin:r.pinCode,latitude:(item.location||r.location)?.latitude,longitude:(item.location||r.location)?.longitude,
    charges:null,balance:null,operator:item.operatorName,operatorPhone:item.operatorMobile,requestLat:item.requestLocation?.latitude,requestLng:item.requestLocation?.longitude,requestTime:dateTime(item.requestLocation?.capturedAt),owner:r.ownerName,ownerPhone:r.ownerMobile,manager:r.managerName,managerPhone:r.managerMobile,sameOwner:r.managerSameAsOwner,mechanic:r.mechanicName,mechanicPhone:r.mechanicMobile,product:isInstall?item.productType:(c.product||m.productType||item.machineType),machineCode:m.machineCode,serial:isInstall?item.serialNumber:(c.serialNumber||m.serialNumber),model:isInstall?item.model:(c.model||m.modelNumber||m.model),invoice:c.invoiceNumber||m.invoiceNumber,invoiceDate:date(c.invoiceDate||m.invoiceDate),purchaseDate:date(m.purchaseDate),manufacturingDate:date(c.manufacturingDate||m.manufacturingDate),installationDate:date(isInstall?item.installationDate:(c.installationDate||m.installationDate)),warranty:c.coverage||m.coverageStatus,warrantyExpiry:m.warrantyExpiryDate,extended:isInstall?item.extendedWarranty:m.extendedWarranty,extendedSource:item.extendedWarrantySource,engineer:r.submittedByName||r.submittedBy?.name||item.engineerName||e?.name,engineerPhone:r.submittedBy?.mobile||e?.mobile,training:r.trainingRecipientName,trainingPhone:r.trainingRecipientMobile,reportText:r.reportText,diagnosis:r.diagnosis,workDone:r.workDone,partsUsed:r.partsUsed,followUp:r.followUp,outcome:r.outcome,engineerRemark:r.engineerRemark,customerRemark:r.customerRemark||c.customerRemarks,notes:item.commissioningNotes,
    certificateDate:date(c.certificateDate),commissioningTime:c.commissioningTime,partNumber:c.partNumber,fabrication:c.manufacturingNumber||c.fabricationNumber,software:c.softwareVersion,phase:c.phase,supply:c.supplyVoltage,neutral:c.neutralEarthVoltage,phaseEarth:c.phaseEarthVoltage,ups:c.upsInstalled,trainingGiven:c.trainingGiven,faq:c.faqExplained,maintenance:c.maintenanceTechnician,manuals:c.manualsTechnician,signer:c.customerSigner,visitType:c.visitType,otherVisit:c.otherVisit,customerType:c.customerType,receivedDate:date(c.receivedDate),receivedTime:c.receivedTime,attendedDate:date(c.attendedDate),attendedTime:c.attendedTime,completedDate:date(c.completedDate),completedTime:c.completedTime,problem:c.problemReported||item.description,issue:item.issueCategory,errorCode:item.errorCode,priority:item.priority,callStatus:c.callStatus,resolution:item.resolutionNotes,
    installationPhoto:imageLink(r.installationPhoto?.url,'View photo'),selfie:imageLink(r.attendancePhoto?.url,'View photo'),invoiceCopy:imageLink(r.invoiceCopy?.url,'View invoice'),certificate:admin&&c.hardcopy?hyperlink(`/report-evidence/installation/${item._id}/certificate`,'View certificate'):'-',proof:admin&&item.extendedWarrantyProof?hyperlink(`/report-evidence/installation/${item._id}/proof`,'View proof'):'-',engineerSignature:signatureLink('engineer',c.engineerSignature),customerSignature:signatureLink('customer',c.customerSignature),stamp:imageLink(c.stamp?.url,'View stamp'),complaintVideo:!isInstall&&item.complaintVideo?hyperlink(`/report-evidence/service/${item._id}/video`,'View video'):'-'};
   writeRow(sheet,row);
   if ((isInstall && item.commissioningCertificate) || (!isInstall && r.template)) writeRow(legacy,{...row,engineerSignature:c.engineerSignature?.length ? 'Captured' : '-',customerSignature:c.customerSignature?.length ? 'Captured' : '-',stamp:c.stamp ? 'Attached' : '-'});
   for(const entry of item.checklist||[])writeRow(repeat,{report:ref,kind:'Checklist',name:entry.label,value:entry.complete?'Yes':'No'});
   if (r.partsUsed) writeRow(repeat,{report:ref,kind:'Parts used',name:r.partsUsed});
   for(const product of item.affectedProducts||[])writeRow(repeat,{report:ref,kind:'Affected product',name:product.productName,value:'-',model:product.model,serial:product.productNumber});
   for(const history of item.statusHistory||[])writeRow(repeat,{report:ref,kind:'Status history',name:history.status,value:[dateTime(history.at),history.changedBy,history.note].filter(Boolean).join(' | ')});
   for(const history of item.auditTrail||[])writeRow(repeat,{report:ref,kind:'Audit entry',name:history.action,value:[dateTime(history.at),history.changedBy,history.message].filter(Boolean).join(' | ')});
   for(const [index,photo] of files.entries())if(photo?.url)writeRow(evidence,{report:ref,type:`Photo ${index+1}`,link:imageLink(photo.url,'View photo')});
  }
  skip+=rows.length;
 }
 sheet.commit();legacy.commit();repeat.commit();evidence.commit();await book.commit();
 } catch (error) { console.error('Report export failed:', error); if (res.headersSent) { res.destroy(error); return; } throw error; }
}
