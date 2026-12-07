const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function stickerPrintHtml(data, quantity) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 500) throw new Error('Enter a sticker quantity from 1 to 500.');
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(data.image || '')) throw new Error('The QR image is unavailable. Refresh and try again.');
  const sticker = `<article class="sticker"><header><img src="/ve-r-mobility.jpg" alt="${escape(data.companyName || 'Ve R Mobility')}"></header><img class="sticker-code" src="${data.image}" alt="Company QR code"><footer>Scan for installation &amp; service</footer></article>`;
  const pages = Array.from({length: Math.ceil(quantity / 12)}, (_, page) => `<section class="sheet">${sticker.repeat(Math.min(12, quantity - page * 12))}</section>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>Company QR stickers — ${quantity}</title><style>
    @page{size:A4;margin:10mm}*{box-sizing:border-box}body{margin:0;background:#eee;font-family:Arial,sans-serif;color:#111}.sheet{width:190mm;display:grid;grid-template-columns:repeat(3,60mm);grid-auto-rows:60mm;gap:5mm;margin:10mm auto;break-after:page;page-break-after:always}.sheet:last-child{break-after:auto;page-break-after:auto}.sticker{background:#fff;border:.2mm dashed #aaa;padding:3mm;display:flex;flex-direction:column;align-items:center;justify-content:center;break-inside:avoid;page-break-inside:avoid;overflow:hidden}header{font-size:9pt;font-weight:bold;text-align:center;line-height:1.15;max-height:8mm;overflow:hidden;width:100%}header img{display:block;width:30mm;height:auto;margin:auto}.sticker-code{display:block;width:40mm;height:40mm;flex-shrink:0}footer{font-size:7pt;text-align:center;line-height:1.2}@media print{body{background:#fff}.sheet{margin:0}.sheet+.sheet{margin-top:0}}
    </style></head><body>${pages}</body></html>`;
}
