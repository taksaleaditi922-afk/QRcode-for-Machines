import { Router } from 'express';
import { authenticate, allowRoles, asyncHandler } from './middleware.js';
import { Customer } from './models.js';
import { SalesCustomer } from './sales-models.js';
const router = Router();
export function nearbyQuery(query) {
  const numeric = key => typeof query[key] === 'string' && query[key].trim() !== '' ? Number(query[key]) : NaN;
  const latitude = numeric('lat'); const longitude = numeric('lng'); const radius = query.radius === undefined ? 10000 : numeric('radius');
  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) || Math.abs(longitude) > 180 || !Number.isFinite(radius) || radius < 100 || radius > 100000) throw Object.assign(new Error('Provide valid lat, lng and radius (100–100000 metres).'), { status: 422 });
  return { latitude, longitude, radius };
}
router.get(['/customers/nearby', '/field/customers/nearby'], authenticate, allowRoles('admin', 'sales', 'engineer'), asyncHandler(async (req, res) => {
  const { latitude, longitude, radius } = nearbyQuery(req.query);
  const search = async (Model, recordType) => {
    const rows = await Model.aggregate([
      { $geoNear: { near: { type: 'Point', coordinates: [longitude, latitude] }, key: 'geoLocation', distanceField: 'distanceMeters', maxDistance: radius, spherical: true, query: { deletedAt: null } } },
      { $limit: 100 }, { $project: { name: 1, mobile: 1, address: 1, geoLocation: 1, distanceMeters: 1, productType: 1, model: 1, serialNumber: 1 } }
    ]);
    // Hydrate encrypted CRM fields before serializing; aggregations bypass getters.
    return rows.map(row => ({ ...Model.hydrate(row).toJSON({ getters: true }), recordType, distanceMeters: row.distanceMeters }));
  };
  const [crm, registered, missingCRM, missingRegistered] = await Promise.all([
    search(SalesCustomer, 'crm'), search(Customer, 'registered'),
    SalesCustomer.countDocuments({ deletedAt: null, geoLocation: { $exists: false } }), Customer.countDocuments({ deletedAt: null, geoLocation: { $exists: false } })
  ]);
  const all = [...crm, ...registered].sort((a, b) => a.distanceMeters - b.distanceMeters);
  res.set('Cache-Control', 'private, no-store').json({ items: all.slice(0, 100), radius, missingLocation: missingCRM + missingRegistered, limited: all.length > 100 || crm.length === 100 || registered.length === 100 });
}));
export default router;
