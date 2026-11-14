export function customerEditPayload(customer, role) {
  const fields = ['name', 'mobile', 'address', 'city', 'state', 'pinCode', 'ownerName', 'managerName', 'managerMobile', ...(customer.recordType === 'registered' ? ['email'] : ['source', 'competitorBrands', ...(role === 'admin' ? ['grade', 'creditDays', 'creditLimit'] : [])])];
  const payload = Object.fromEntries(fields.filter(k => customer[k] !== undefined && customer[k] !== null).map(k => [k, typeof customer[k] === 'string' ? customer[k].trim() : customer[k]]));
  if (customer._id) payload.version = customer.version ?? customer.__v;
  const lat = customer.location?.latitude; const lng = customer.location?.longitude;
  const present = v => v !== undefined && v !== null && v !== '';
  if (present(lat) || present(lng)) {
    if (!present(lat) || !present(lng) || !Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng)) || Math.abs(Number(lat)) > 90 || Math.abs(Number(lng)) > 180) throw new Error('Enter both valid latitude and longitude, or leave both location fields empty.');
    payload.location = { latitude: Number(lat), longitude: Number(lng) };
  }
  return payload;
}
