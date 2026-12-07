export function hasInstallationLocation(values) {
  const { latitude, longitude } = values;
  const present = value => value !== '' && value != null && Number.isFinite(Number(value));
  return present(latitude) && present(longitude) && Math.abs(Number(latitude)) <= 90 && Math.abs(Number(longitude)) <= 180;
}

export function installationCustomerLocation(customer, draft = {}) {
  const saved = { latitude: customer?.location?.latitude ?? '', longitude: customer?.location?.longitude ?? '' };
  const coordinates = hasInstallationLocation(draft) ? { latitude: draft.latitude, longitude: draft.longitude } : saved;
  return {
    ...coordinates,
    siteAddress: draft.siteAddress || customer?.address || '',
    state: draft.state || customer?.state || '',
    district: draft.district || customer?.district || '',
    city: draft.city || customer?.city || '',
    pinCode: draft.pinCode || customer?.pinCode || ''
  };
}
