export function hasInstallationLocation(values) {
  const { latitude, longitude } = values;
  const present = value => value !== '' && value != null && Number.isFinite(Number(value));
  return present(latitude) && present(longitude) && Math.abs(Number(latitude)) <= 90 && Math.abs(Number(longitude)) <= 180;
}
