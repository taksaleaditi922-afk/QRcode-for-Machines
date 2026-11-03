export async function captureLocation({ geolocation = globalThis.navigator?.geolocation, secureContext = globalThis.isSecureContext } = {}) {
  if (secureContext === false) throw new Error('Location requires HTTPS or localhost. A phone opening an http://192.168… address cannot use GPS. Open the HTTPS site instead.');
  if (!geolocation) throw new Error('This browser does not provide location access. Use a location-enabled browser or enter coordinates manually.');
  const locate = highAccuracy => new Promise((resolve, reject) => geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: highAccuracy, maximumAge: 0, timeout: highAccuracy ? 12000 : 15000 }));
  let position;
  try { position = await locate(true); }
  catch (error) {
    if (error.code === 1) throw new Error('Location permission is blocked. Allow Location in this site’s browser settings and turn on device Location Services, then retry.');
    try { position = await locate(false); }
    catch (fallback) {
      if (fallback.code === 1) throw new Error('Location permission is blocked. Allow Location in this site’s browser settings and turn on device Location Services, then retry.');
      throw new Error(fallback.code === 3 ? 'Location timed out. Turn on device Location Services, check your connection and retry, or enter coordinates manually.' : 'Your device could not determine its location. Enable Location Services and browser location access, or enter coordinates manually.');
    }
  }
  const { latitude, longitude, accuracy } = position.coords || {};
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) throw new Error('The browser returned an invalid location. Retry or enter coordinates manually.');
  return { latitude, longitude, ...(Number.isFinite(accuracy) ? { accuracy } : {}) };
}
