import { Schema } from 'mongoose';
import { config } from './config.js';

export function point(location) {
  const lat = location?.latitude; const lng = location?.longitude;
  if (lat === undefined || lng === undefined || lat === null || lng === null || lat === '' || lng === '') return undefined;
  if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng)) || Math.abs(Number(lat)) > 90 || Math.abs(Number(lng)) > 180) return undefined;
  return { type: 'Point', coordinates: [Number(lng), Number(lat)] };
}

export async function geocode(address, { key = config.googleMapsKey, fetcher = fetch } = {}) {
  if (!key || !address?.trim()) return { status: 'unavailable' };
  try {
    const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
    url.searchParams.set('address', address); url.searchParams.set('key', key);
    const response = await fetcher(url, { signal: AbortSignal.timeout(6000) });
    if (!response.ok) return { status: 'unavailable' };
    const data = await response.json();
    const result = data.results?.[0];
    if (data.status !== 'OK') return { status: data.status === 'ZERO_RESULTS' ? 'not_found' : 'unavailable' };
    const geo = point({ latitude: result?.geometry?.location?.lat, longitude: result?.geometry?.location?.lng });
    return geo ? { status: 'located', geo, source: 'address' } : { status: 'not_found' };
  } catch { return { status: 'unavailable' }; }
}

const reverseCache = new Map();
let reverseQueue = Promise.resolve();
let lastReverseRequestAt = 0;
const reverseCacheTtl = 24 * 60 * 60 * 1000;

export function reverseGeocode(latitude, longitude, { fetcher = fetch, minIntervalMs = 1000 } = {}) {
  const lat = Number(latitude); const lng = Number(longitude);
  if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) {
    throw Object.assign(new Error('Provide valid latitude and longitude.'), { status: 422 });
  }
  const key = `${lat.toFixed(5)},${lng.toFixed(5)}`;
  const cached = reverseCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.result);
  const task = reverseQueue.then(async () => {
    const queuedCache = reverseCache.get(key);
    if (queuedCache && queuedCache.expiresAt > Date.now()) return queuedCache.result;
    const wait = Math.max(0, lastReverseRequestAt + minIntervalMs - Date.now());
    if (wait) await new Promise(resolve => setTimeout(resolve, wait));
    lastReverseRequestAt = Date.now();
    const url = new URL('https://nominatim.openstreetmap.org/reverse');
    url.searchParams.set('format', 'jsonv2');
    url.searchParams.set('addressdetails', '1');
    url.searchParams.set('lat', String(lat));
    url.searchParams.set('lon', String(lng));
    let response;
    try {
      response = await fetcher(url, {
        headers: { 'User-Agent': 'QR-Machine-Care/1.0', 'Accept-Language': 'en' },
        signal: AbortSignal.timeout(8000)
      });
    } catch {
      throw Object.assign(new Error('OpenStreetMap address lookup is temporarily unavailable. Your GPS coordinates were captured; enter the address manually or retry.'), { status: 502 });
    }
    if (!response.ok) throw Object.assign(new Error('OpenStreetMap address lookup failed. Your GPS coordinates were captured; enter the address manually or retry.'), { status: 502 });
    let data;
    try { data = await response.json(); }
    catch { throw Object.assign(new Error('OpenStreetMap returned unreadable address data. Your GPS coordinates were captured; enter the address manually or retry.'), { status: 502 }); }
    if (data.error || !data.address || !data.display_name) {
      throw Object.assign(new Error('No address details were found for this GPS location. Your coordinates were captured; enter the address manually.'), { status: 404 });
    }
    const parts = data.address;
    const result = {
      address: data.display_name,
      city: parts.city || parts.town || parts.village || parts.municipality || parts.city_district || '',
      state: parts.state || '',
      district: parts.state_district || parts.district || parts.county || parts.city_district || '',
      pinCode: parts.postcode || ''
    };
    reverseCache.set(key, { result, expiresAt: Date.now() + reverseCacheTtl });
    if (reverseCache.size > 1000) reverseCache.delete(reverseCache.keys().next().value);
    return result;
  });
  reverseQueue = task.then(() => undefined, () => undefined);
  return task;
}

// Keep the existing latitude/longitude fields compatible with older clients.
export function customerLocation(schema) {
  schema.add({
    geoLocation: { type: new Schema({ type: { type: String, enum: ['Point'], required: true }, coordinates: { type: [Number], required: true, validate: v => v.length === 2 && v.every(Number.isFinite) && Math.abs(v[0]) <= 180 && Math.abs(v[1]) <= 90 } }, { _id: false }), default: undefined },
    locationSource: { type: String, enum: ['gps', 'address'] },
    geocodingStatus: { type: String, enum: ['located', 'not_found', 'unavailable'] }
  });
  schema.index({ geoLocation: '2dsphere' });
  schema.pre('validate', async function () {
    if (this.isModified('location')) {
      const geo = point(this.location);
      if (geo) { this.geoLocation = geo; this.locationSource = 'gps'; this.geocodingStatus = 'located'; return; }
    }
    if (this.isModified('address') && this.locationSource !== 'gps' && !this.$locals.skipImportGeocoding) {
      const result = await geocode(this.address, { key: process.env.NODE_TEST_CONTEXT ? '' : config.googleMapsKey });
      this.geoLocation = result.geo; this.locationSource = result.source; this.geocodingStatus = result.status;
    }
  });
  schema.pre('findOneAndUpdate', async function () {
    const update = this.getUpdate(); const values = update?.$set;
    if (!values) return;
    const geo = point(values.location);
    if (geo) { Object.assign(values, { geoLocation: geo, locationSource: 'gps', geocodingStatus: 'located' }); return; }
    if (values.address !== undefined) {
      const before = await this.model.findOne(this.getFilter()).select('address locationSource geoLocation');
      if (before && (before.address !== values.address || !before.geoLocation) && before.locationSource !== 'gps') {
        const result = await geocode(values.address, { key: process.env.NODE_TEST_CONTEXT ? '' : config.googleMapsKey });
        values.geocodingStatus = result.status;
        if (result.geo) Object.assign(values, { geoLocation: result.geo, locationSource: 'address' });
        else { update.$unset = { ...update.$unset, geoLocation: '', locationSource: '' }; }
      }
    }
  });
}
