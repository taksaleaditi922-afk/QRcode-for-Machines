const exactText = /\b(?:gst(?:in)?|hsn|sac|sku|pan|udyam|ifsc|iban|upi|utr|otp|pin|password|passcode|username|url|email|e-mail|phone|mobile|latitude|longitude|serial|barcode|qr|code|id|reference|version|voltage|ticket no|invoice no|invoice number|account number|bank account|part no|part number|fabrication number|model)\b/i;
const personName = /\b(?:name|given name|family name)\b/i;

export function applyWritingAssistance(field) {
  if (!field?.matches?.('input, textarea, [contenteditable="true"], [contenteditable="plaintext-only"]')) return;
  if (field.disabled || field.readOnly) return;

  const labels = [...(field.labels || [])].map(label => label.textContent);
  const metadata = [field.name, field.id, field.getAttribute('aria-label'), field.getAttribute('placeholder'), ...labels]
    .filter(Boolean).join(' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]/g, ' ');
  const autocomplete = field.autocomplete || '';
  const exactAutocomplete = /(?:^|\s)(?:username|current-password|new-password|one-time-code|email|url|tel(?:-[\w-]+)?|postal-code|cc-[\w-]+)(?:\s|$)/.test(autocomplete);
  const allowsText = field.tagName !== 'INPUT' || ['text', 'search'].includes(field.type);
  const enabled = allowsText && field.autocapitalize !== 'characters' && !exactAutocomplete && !(field.tagName === 'INPUT' && exactText.test(metadata));
  const nameField = field.tagName === 'INPUT' && personName.test(metadata);
  if (!field.hasAttribute('spellcheck')) field.spellcheck = enabled;
  if (!field.hasAttribute('autocorrect')) field.setAttribute('autocorrect', enabled && !nameField ? 'on' : 'off');
  if (!field.hasAttribute('autocapitalize')) field.autocapitalize = enabled ? (nameField ? 'words' : 'sentences') : 'off';
}
