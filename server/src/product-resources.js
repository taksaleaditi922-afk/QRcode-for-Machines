import { createHmac } from 'node:crypto';
import { config } from './config.js';
import { accessFor } from './access-control.js';
import { documentPermission } from './document-permissions.js';
import { Router } from 'express';
import { access, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import multer from 'multer';
import { z } from 'zod';
import { Product } from './sales-models.js';
import { Installation, Machine } from './models.js';
import { authenticate, allowRoles, asyncHandler } from './middleware.js';
import { serviceTicketSession } from './ticket-products.js';
import { uploadDirectory } from './storage.js';

export const documentTypes = ['Pre-installation checklist', 'Packing list', 'Product diagram', 'Maintenance schedule', 'Periodic maintenance tips', 'Preventive maintenance guidelines', 'Service/repair manual', 'Spare parts manual', 'User manual'];
const idPattern = /^[a-f0-9-]{36}\.(pdf|jpg|png|webp|mp4|webm)$/;
const asset = z.object({ file: z.string().regex(idPattern), name: z.string().min(1).max(200) });
const fileType = extensions => asset.extend({ file: z.string().regex(idPattern).refine(file => extensions.includes(file.split('.').at(-1)), 'Invalid file type for this resource.') });
export const productResourceFields = {
  warrantyMonths: z.coerce.number().int().min(1).max(600).nullable().optional(),
  manufacturingDate: z.string().date().nullable().optional(),
  preInstallationChecklist: z.array(z.string().trim().min(1).max(300)).max(100).optional(),
  packingList: z.array(z.string().trim().min(1).max(300)).max(100).optional(),
  diagram: fileType(['jpg', 'png', 'webp']).nullable().optional(),
  video: fileType(['mp4', 'webm']).nullable().optional(),
  videoUrl: z.string().url().regex(/^https?:\/\//i).max(2000).nullable().optional(),
  documents: z.array(fileType(['pdf', 'jpg', 'png', 'webp']).extend({ type: z.enum(documentTypes), validUntil: z.string().date().nullable().optional() })).max(40).optional()
};
const fields = Object.keys(productResourceFields).join(' ');
const opaqueId = file => createHmac('sha256', config.jwtSecret).update(file).digest('hex');
const privateDirectory = resolve(uploadDirectory, '.private-resources');
const fail = (message, status = 422) => Object.assign(new Error(message), { status });
const extensions = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/webm': 'webm' };
const signatures = {
  pdf: b => b.subarray(0, 5).toString() === '%PDF-',
  jpg: b => b.subarray(0, 3).toString('hex') === 'ffd8ff',
  png: b => b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a',
  webp: b => b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP',
  mp4: b => b.subarray(4, 8).toString() === 'ftyp',
  webm: b => b.subarray(0, 4).toString('hex') === '1a45dfa3'
};
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 30 * 1024 * 1024, files: 1, fields: 0 } }).single('file');
export const resourceRouter = Router();
const proofPattern = /^[a-f0-9]{24}-[a-f0-9-]{36}\.(jpg|png|webp)$/;
export async function installationProof(user, file, message = 'Upload a photo as extended warranty proof.') {
  if (typeof file !== 'string' || !proofPattern.test(file) || !file.startsWith(String(user.id) + '-')) throw fail(message);
  try { await access(resolve(privateDirectory, file)); }
  catch { throw fail(message); }
  return file;
}
resourceRouter.get('/installation-proof/:id', authenticate, allowRoles('admin'), asyncHandler(async (req, res, next) => {
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) throw fail('Invalid installation.');
  const record = await Installation.findById(req.params.id).select('+extendedWarrantyProof').lean();
  const file = record?.extendedWarrantyProof;
  if (!file || !proofPattern.test(file)) throw fail('Proof photo not found.', 404);
  res.set('Cache-Control', 'private, no-store').attachment('extended-warranty-proof.' + file.split('.').at(-1)).sendFile(resolve(privateDirectory, file), error => { if (error) next(error); });
}));
resourceRouter.get('/installation-certificate/:id', authenticate, allowRoles('admin', 'service'), asyncHandler(async (req, res, next) => {
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) throw fail('Invalid installation.');
  const record = await Installation.findById(req.params.id).select('+commissioningCertificate').lean();
  const file = record?.commissioningCertificate?.hardcopy;
  if (!file || !proofPattern.test(file)) throw fail('Certificate hardcopy not found.', 404);
  res.set('Cache-Control', 'private, no-store').attachment('commissioning-certificate.' + file.split('.').at(-1)).sendFile(resolve(privateDirectory, file), error => { if (error) next(error); });
}));
const ticketVideoPattern = /^[a-f0-9]{24}-[a-f0-9-]{36}\.(mp4|webm)$/;
export const ticketVideoUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024, files: 1, fields: 0 } }).single('file');

export async function storeTicketVideo(customerId, upload) {
  const extension = extensions[upload?.mimetype];
  if (!['mp4', 'webm'].includes(extension) || !signatures[extension](upload.buffer)) throw fail('Choose a valid MP4 or WebM video.');
  const file = customerId + '-' + randomUUID() + '.' + extension;
  await mkdir(privateDirectory, { recursive: true });
  await writeFile(resolve(privateDirectory, file), upload.buffer, { flag: 'wx' });
  return file;
}

export async function verifyTicketVideo(customerId, file) {
  if (!ticketVideoPattern.test(file) || !file.startsWith(String(customerId) + '-')) throw fail('Upload a valid video for this customer.');
  try { await access(resolve(privateDirectory, file)); }
  catch { throw fail('Upload a valid video for this customer.'); }
  return file;
}

export function sendTicketVideo(res, next, file) {
  if (!file || !ticketVideoPattern.test(file)) throw fail('Video not found.', 404);
  res.set('Cache-Control', 'private, no-store').attachment('service-complaint.' + file.split('.').at(-1)).sendFile(resolve(privateDirectory, file), error => { if (error) next(error); });
}
export const proofUpload = Router();
proofUpload.post('/', authenticate, allowRoles('engineer', 'admin', 'service'), multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 0 } }).single('file'), asyncHandler(async (req, res) => {
  const extension = extensions[req.file?.mimetype];
  if (!['jpg', 'png', 'webp'].includes(extension) || !signatures[extension](req.file.buffer)) throw fail('Choose a valid JPEG, PNG or WebP photo.');
  const file = String(req.user.id) + '-' + randomUUID() + '.' + extension;
  await mkdir(privateDirectory, { recursive: true });
  await writeFile(resolve(privateDirectory, file), req.file.buffer, { flag: 'wx' });
  res.status(201).json({ file });
}));
resourceRouter.post('/upload', authenticate, allowRoles('admin'), upload, asyncHandler(async (req, res) => {
  const extension = extensions[req.file?.mimetype];
  if (!extension || !signatures[extension](req.file.buffer)) throw fail('Choose a valid PDF, JPEG, PNG, WebP, MP4 or WebM file.');
  const limit = ['mp4', 'webm'].includes(extension) ? 30 : 10;
  if (req.file.size > limit * 1024 * 1024) throw fail('This file exceeds the ' + limit + ' MB limit.', 413);
  const file = randomUUID() + '.' + extension;
  await mkdir(privateDirectory, { recursive: true });
  await writeFile(resolve(privateDirectory, file), req.file.buffer, { flag: 'wx' });
  res.status(201).json({ file, name: req.file.originalname.slice(0, 200) });
}));

export function visibleResources(product, customer = false) {
  if (!product) return {};
  if (customer) return { video: product.video, videoUrl: product.videoUrl, documents: (product.documents || []).filter(doc => doc.type === 'User manual') };
  return Object.fromEntries(Object.keys(productResourceFields).map(key => [key, product[key]]));
}

async function resourceContext(req) {
  const customer = !['admin', 'engineer', 'sales'].includes(req.user.role);
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) throw fail('Invalid product reference.');
  if (!customer) return { product: await Product.findById(req.params.id).select(fields).lean(), customer };
  const session = await serviceTicketSession(req.user, req.params.id);
  const owned = session.products?.some(machine => String(machine._id) === req.params.id);
  if (!owned) throw fail('This machine is unavailable.', 404);
  const machine = await Machine.findById(req.params.id).select('product').lean();
  return { product: machine?.product && await Product.findById(machine.product).select(fields).lean(), customer };
}
resourceRouter.get('/catalogue', authenticate, allowRoles('admin', 'engineer', 'sales'), asyncHandler(async (req, res) => {
  const query = String(req.query.search || '').trim().slice(0, 100);
  const filter = { active: true, itemType: { $ne: 'service' } };
  if (query) { const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); filter.$or = ['name', 'model', 'itemCode'].map(field => ({ [field]: { $regex: escaped, $options: 'i' } })); }
  const items = await Product.find(filter).select('name model itemCode').sort({ name: 1 }).lean();
  res.set('Cache-Control', 'private, no-store').json({ items });
}));
async function resourcesFor(req, product, customer) {
 const resources = visibleResources(product, customer);
 if (customer || req.user.role === 'admin') return resources;
 const access = await accessFor(req.user);
 for (const [field, label] of [['preInstallationChecklist','Pre-installation checklist'],['packingList','Packing list'],['diagram','Product diagram']]) if (access[documentPermission(label)] === 'hidden') delete resources[field];
 resources.documents = (resources.documents || []).filter(doc => documentPermission(doc.type) && access[documentPermission(doc.type)] !== 'hidden');
 return resources;
}
resourceRouter.get('/:id', authenticate, asyncHandler(async (req, res) => {
 const { product, customer } = await resourceContext(req);
 if (!product) throw fail('Product not found.', 404);
 const resources = await resourcesFor(req,product,customer);
 if (!customer && req.user.role !== 'admin') {
   resources.documents = (resources.documents || []).map(({file,name,type,validUntil})=>({name,type,validUntil,documentId: opaqueId(file)}));
   if (resources.diagram) resources.diagram = {name:resources.diagram.name,documentId:opaqueId(resources.diagram.file)};
 }
 res.set('Cache-Control', 'private, no-store').json(resources);
}));
resourceRouter.get('/:id/view/:documentId', authenticate, allowRoles('admin','engineer','sales'), asyncHandler(async(req,res,next)=>{
 const { product } = await resourceContext(req); if (!product) throw fail('Product not found.',404);
 const resources=await resourcesFor(req,product,false);
 const file=[resources.diagram,...(resources.documents||[])].find(entry=>entry?.file && opaqueId(entry.file)===req.params.documentId);
 if (!file || !idPattern.test(file.file) || !['pdf','jpg','png','webp'].includes(file.file.split('.').at(-1))) throw fail('File not found.',404);
 const name=file.file;
 res.set({'Cache-Control':'private, no-store','Content-Disposition':'inline','X-Content-Type-Options':'nosniff'}).type(name.split('.').at(-1)).sendFile(resolve(privateDirectory,name),error=>{if(error)next(error);});
}));
resourceRouter.get('/:id/files/:file', authenticate, asyncHandler(async (req, res, next) => {
 const { product, customer } = await resourceContext(req);
 const resources = await resourcesFor(req,product,customer);
 const file = [resources.diagram, resources.video, ...(resources.documents || [])].find(asset => asset?.file === req.params.file);
 if (!file || !idPattern.test(file.file)) throw fail('File not found.', 404);
 if (!customer && req.user.role !== 'admin' && file !== resources.video) throw fail('Open this document in the Documents viewer.',403);
 res.set('Cache-Control', 'private, no-store').attachment(file.name).sendFile(resolve(privateDirectory, file.file), { headers: { 'Content-Type': Object.keys(extensions).find(type => extensions[type] === file.file.split('.').at(-1)) } }, error => { if (error) next(error); });
}));
