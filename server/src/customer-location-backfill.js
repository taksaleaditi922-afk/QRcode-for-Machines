import { Customer, Installation, Machine } from './models.js';
import { SalesCustomer } from './sales-models.js';
import { QrCode } from './qr/qr-model.js';
import { point } from './customer-location.js';

// Derived coordinates only: do not geocode all existing addresses or change customer versions.
export async function backfillCustomerGPS() {
  let updated = 0;
  for (const [Model, type] of [[SalesCustomer, 'crm'], [Customer, 'registered']]) {
    for await (const customer of Model.find({ deletedAt: null, geoLocation: { $exists: false } }).select('location machine').cursor()) {
      let geo = point(customer.location);
      if (!geo) {
        const qr = await QrCode.findOne({ customerType: type, customerId: customer._id, status: 'assigned', 'installationLocation.coordinates.0': { $exists: true } }).select('installationLocation');
        if (qr) { const [lng, lat] = qr.installationLocation.coordinates; geo = point({ latitude: lat, longitude: lng }); }
      }
      if (!geo) {
        const machineIds = type === 'registered' ? [customer.machine] : await Machine.find({ salesCustomer: customer._id }).distinct('_id');
        const installation = await Installation.findOne({ machine: { $in: machineIds } }).sort({ installationDate: -1 }).select('location');
        geo = point(installation?.location);
      }
      if (geo) {
        const result = await Model.updateOne({ _id: customer._id, geoLocation: { $exists: false } }, { $set: { geoLocation: geo, locationSource: 'gps', geocodingStatus: 'located' } }, { timestamps: false });
        updated += result.modifiedCount;
      }
    }
  }
  return updated;
}
