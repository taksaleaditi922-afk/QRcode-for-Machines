export function customerEditPayload(customer, role) {
  if (customer.managerSameAsOwner) customer = updateCustomerContact(customer, 'managerSameAsOwner', true);
  const fields = ['machinePhoto', 'competitorBrands', 'contacts', 'contactPerson', 'userName', 'userMobile', ...(role === 'admin' ? ['openingBalance', 'openingBalanceDate', 'grade'] : []), 'category', 'subCategory', 'gstin', 'shippingAddress', 'email', 'name', 'mobile', 'address', 'city', 'state', 'district', 'pinCode', 'ownerName', 'ownerMobile', 'managerSameAsOwner', 'managerName', 'managerMobile', ...(customer.recordType === 'registered' ? ['email'] : ['source', ...(role === 'admin' ? ['grade', 'creditDays', 'creditLimit'] : [])])];
  const payload = Object.fromEntries(fields.filter(k => customer[k] !== undefined && (customer[k] !== null || k === 'machinePhoto')).map(k => [k, typeof customer[k] === 'string' ? customer[k].trim() : customer[k]]));
  if (customer._id) payload.version = customer.version ?? customer.__v;
  const lat = customer.location?.latitude; const lng = customer.location?.longitude;
  const present = v => v !== undefined && v !== null && v !== '';
  if (present(lat) || present(lng)) {
    if (!present(lat) || !present(lng) || !Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng)) || Math.abs(Number(lat)) > 90 || Math.abs(Number(lng)) > 180) throw new Error('Enter both valid latitude and longitude, or leave both location fields empty.');
    payload.location = { latitude: Number(lat), longitude: Number(lng) };
  }
  return payload;
}

export function updateCustomerContact(customer, key, value) {
  const updated = { ...customer, [key]: value };
  if (updated.managerSameAsOwner) {
    updated.managerName = updated.ownerName || '';
    updated.managerMobile = updated.ownerMobile || '';
  }
  return updated;
}
