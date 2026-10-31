export function safeReturnTo(value) {
  if (typeof value !== 'string') return null;
  return /^\/q\/QR-[A-F0-9]{24}(?:\?as=customer)?$/i.test(value) || /^\/m\/[A-Z0-9]+(?:\/(customer|engineer))?$/i.test(value) ? value : null;
}
export const loginDestination = fallback => safeReturnTo(new URLSearchParams(window.location.search).get('returnTo')) || fallback;
export function staffSession() {
  const active = localStorage.getItem('vr1-active-role');
  const roles = ['engineer','sales','admin']; const preferred = roles.includes(active) ? [active,...roles.filter(r=>r!==active)] : roles;
  for(const role of preferred) { const prefix=role==='admin'?'nexus':role; const token=localStorage.getItem(prefix+'-token'); if(token) return {role,token,prefix}; }
  return null;
}
