export function cameraAccessHelp(location, secureContext) {
  if (secureContext) return null;
  let url;
  try { url = new URL(location.href); } catch { return null; }
  if (url.protocol !== 'http:') return null;
  const host = url.hostname;
  const privateHost = /^192\.168\./.test(host) || /^10\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host);
  if (!privateHost) return null;
  url.hostname = 'localhost';
  return { localUrl: url.href };
}
