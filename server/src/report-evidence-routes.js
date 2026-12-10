import { Router } from 'express';
import { authenticate, allowRoles, asyncHandler } from './middleware.js';
import { Installation, Ticket } from './models.js';
const router=Router();
router.get('/:type/:id/signature/:person',authenticate,allowRoles('admin','service'),asyncHandler(async(req,res)=>{
 const {type,id,person}=req.params;
 if(!['installation','service'].includes(type)||!['customer','engineer'].includes(person)||!/^[a-f0-9]{24}$/i.test(id))return res.status(404).json({message:'Evidence not found.'});
 if(type==='installation'&&req.user.role!=='admin')return res.status(403).json({message:'Admin access required.'});
 const item=type==='installation'?await Installation.findById(id).select('+commissioningCertificate').lean():await Ticket.findById(id).lean();
 const strokes=(type==='installation'?item?.commissioningCertificate:item?.serviceReport?.template)?.[person+'Signature'];
 if(!Array.isArray(strokes)||!strokes.length)return res.status(404).json({message:'Signature not recorded.'});
 const paths=strokes.map(stroke=>'<polyline points="'+stroke.filter(point=>Array.isArray(point)&&point.length===2&&point.every(n=>Number.isFinite(n)&&n>=0&&n<=1)).map(([x,y])=>`${Math.round(x*800)},${Math.round(y*240)}`).join(' ')+'"/>').join('');
 res.set({'Content-Type':'image/svg+xml','Cache-Control':'private, no-store','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'"}).send(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 240"><rect width="800" height="240" fill="white"/><g fill="none" stroke="#162f26" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${paths}</g></svg>`);
}));
export default router;
