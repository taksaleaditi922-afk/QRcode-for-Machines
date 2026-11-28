export function deploymentIssues(env) {
  const errors=[], warnings=[];
  if(env.NODE_ENV!=='production') errors.push('Set NODE_ENV=production for deployment.');
  if(!/^mongodb(?:\+srv)?:\/\//.test(env.MONGODB_URI||'')) errors.push('Set MONGODB_URI to the production MongoDB connection string.');
  if(!env.JWT_SECRET||env.JWT_SECRET.length<32||/replace|change.?me|development/i.test(env.JWT_SECRET)) errors.push('Set a unique JWT_SECRET of at least 32 characters.');
  if(!/^[a-f0-9]{64}$/i.test(env.SALES_PII_KEY||'')) errors.push('Set SALES_PII_KEY to a stable 32-byte hex encryption key. Keep the existing key when migrating encrypted data.');
  function secureOrigin(value){try{const url=new URL(value);return url.protocol==='https:'&&url.origin===value.replace(/\/$/,'')&&!url.username&&!url.password&&!/^(localhost|127\.|192\.168\.|10\.|\[::1\])/.test(url.hostname);}catch{return false;}}
  if(!secureOrigin(env.PUBLIC_APP_URL||'')) errors.push('Set PUBLIC_APP_URL to the permanent public HTTPS origin, without a path.');
  const origins=(env.CLIENT_URL||'').split(',').map(value=>value.trim()).filter(Boolean);
  if(!origins.length||!origins.every(secureOrigin)) errors.push('CLIENT_URL must contain only the deployed HTTPS origin(s), comma-separated.');
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(env.ADMIN_EMAIL||'')) errors.push('Set ADMIN_EMAIL for the designated system administrator.');
  const password=env.ADMIN_PASSWORD||'';if(password.length<12||new TextEncoder().encode(password).length>72) errors.push('Set ADMIN_PASSWORD to 12-72 UTF-8 bytes for initial administrator setup.');
  if(!(env.MSG91_AUTH_KEY&&env.MSG91_TEMPLATE_ID||env.TWILIO_ACCOUNT_SID&&env.TWILIO_AUTH_TOKEN&&env.TWILIO_FROM)) errors.push('Configure MSG91 or Twilio: customer phone verification requires real SMS in production.');
  if(!env.UPLOAD_DIR||!env.FINANCE_RECEIPT_DIR) warnings.push('Configure UPLOAD_DIR and FINANCE_RECEIPT_DIR on persistent storage; otherwise files can be lost during redeploys.');
  if(!(env.SMTP_HOST&&env.SMTP_FROM)) warnings.push('Email notifications need SMTP_HOST and SMTP_FROM.');
  return {errors,warnings};
}
