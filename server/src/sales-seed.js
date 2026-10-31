import { Product, SalesCustomer } from './sales-models.js';
export async function seedSales() {
  for (const p of [
    { name: 'Two-post hydraulic lift', make: 'VR Mobility', model: 'HL-4000', specifications: '4 tonne lifting capacity', price: 145000, tax: 18, stock: 12 },
    { name: '3D wheel aligner', make: 'VR Mobility', model: 'WA-3D', specifications: 'Camera-based alignment system', price: 275000, tax: 18, stock: 5 },
    { name: 'Automatic tyre changer', make: 'VR Mobility', model: 'TC-24', specifications: '10–24 inch wheel compatibility', price: 85000, tax: 18, stock: 8 },
    { name: 'Wheel balancer', make: 'VR Mobility', model: 'WB-200', specifications: 'Digital balancing system', price: 65000, tax: 18, stock: 0 }
  ]) await Product.updateOne({ model: p.model }, { $setOnInsert: p }, { upsert: true });
  if (!await SalesCustomer.exists({ source: 'Visit' })) await SalesCustomer.create({ name: 'Demo Auto Workshop', mobile: '9000000000', address: 'Demo Industrial Estate, Pune, Maharashtra 411001', source: 'Visit', grade: 'A', creditDays: 30, creditLimit: 500000, competitorBrands: 'Example existing lift', location: { latitude: 18.5204, longitude: 73.8567 } });
}
