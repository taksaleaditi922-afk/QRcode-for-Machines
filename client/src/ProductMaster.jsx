import { ResourceEditor, ResourceLinks } from './ProductResources.jsx';
import { CustomerCategoryFields } from './CustomerCategories.jsx';
import { useEffect, useRef, useState } from 'react';
import { Camera, Package, Plus, RefreshCw, Search, Sparkles, X } from 'lucide-react';
import ProductImport from './ProductImport.jsx';
import { uploadImage } from './api.js';
import './product-master.css';
const today = () => new Date().toLocaleDateString('en-CA');
const blank = () => ({ category:'', subCategory:'', name: '', make: '', model: '', itemType: 'product', hsn: '', itemCode: '', specifications: '', unit: 'NOS', secondaryUnit: '', conversionFactor: 1, price: 0, salePrice: 0, salePriceIncludesTax: false, mrp: 0, discount: 0, discountType: 'percentage', wholesalePrice: 0, wholesalePriceIncludesTax: false, minWholesaleQty: 0, purchasePrice: 0, purchasePriceIncludesTax: false, tax: 18, stock: 0, stockValuePrice: 0, stockAsOf: today(), minStock: 0, stockLocation: '', batch: '', image: null });
const money = n => Number(n || 0).toLocaleString('en-IN', { style: 'currency', currency: 'INR' });
export default function ProductMaster({ products, request, onSaved, admin }) {
  const [form, setForm] = useState(null); const [tab, setTab] = useState('pricing'); const [units, setUnits] = useState(false); const [search, setSearch] = useState(''); const [error, setError] = useState(''); const [notice, setNotice] = useState(''); const [busy, setBusy] = useState(false); const [image, setImage] = useState(null); const editor = useRef(null);
  const [resourceUpload, setResourceUpload] = useState(false);
  const [editorRevision, setEditorRevision] = useState(0);
  const [categories,setCategories]=useState([]),[categoryError,setCategoryError]=useState(''),[categoryLoading,setCategoryLoading]=useState(true);
  async function loadCategories(){setCategoryLoading(true);setCategoryError('');try{setCategories((await request('/product-categories')).items);}catch(e){setCategoryError(e.message);}finally{setCategoryLoading(false);}}
  useEffect(()=>{loadCategories();},[]);
  const change = (key, value) => setForm(current => ({ ...current, [key]: value }));
  function edit(product) { setForm(product ? { ...blank(), ...product, salePrice: product.salePrice ?? product.price } : blank()); setImage(null); setError(''); setNotice(''); setTab('pricing'); setUnits(false); requestAnimationFrame(() => editor.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })); }
  const field = (key, label, type = 'text', options = {}) => <label className="field-label" key={key}>{label}<input type={type} value={form[key] ?? ''} min={type === 'number' ? 0 : undefined} step={type === 'number' ? (['stock', 'minStock', 'minWholesaleQty'].includes(key) ? 1 : 'any') : undefined} {...options} onChange={e => change(key, type === 'number' ? e.target.value : e.target.value)} /></label>;
  function priceField(key, label, taxKey) {
    return <div className="pm-pricing-split">
      <label className="field-label">{label}
        <span className="pm-currency-field"><span aria-hidden="true">₹</span><input type="number" min="0" step="0.01" required value={form[key]} onChange={e => change(key, e.target.value)} /></span>
      </label>
      <label className="field-label">Tax basis
        <select aria-label={`${label} tax basis`} value={String(form[taxKey])} onChange={e => change(taxKey, e.target.value === 'true')}>
          <option value="false">Without tax</option><option value="true">With tax</option>
        </select>
      </label>
    </div>;
  }
  async function save(e) {
    e.preventDefault(); if (resourceUpload) return; const again = e.nativeEvent.submitter?.value === 'new'; setBusy(true); setError(''); setNotice('');
    try {
      const data = { ...form, price: Number(form.salePrice) };
      if (image) data.image = await uploadImage(image, localStorage.getItem('nexus-token'));
      const saved = await request('/sales/products' + (form._id ? '/' + form._id : ''), { method: form._id ? 'PATCH' : 'POST', body: JSON.stringify(data) });
      setForm(again ? blank() : null); setEditorRevision(value => value + 1); setImage(null); setNotice(`${saved.name} saved.`);
      try { await onSaved(); } catch { setNotice(`${saved.name} saved. Refresh the catalogue to see the latest list.`); }
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  const filtered = products.filter(p => [p.name, p.make, p.model, p.itemCode, p.hsn].join(' ').toLowerCase().includes(search.toLowerCase()));
  return <section className="product-master"><div className="pm-heading"><div><span className="eyebrow">CATALOGUE & INVENTORY</span><h2>Product master</h2><p className="muted">Items, services, pricing and stock in one place.</p></div>{admin && <button className="button button-primary button-sm" onClick={() => edit()}><Plus size={17} /> Add item</button>}</div>
    {admin && <ProductImport onImported={onSaved} />}{notice && <p className="info-note" role="status">{notice}</p>}
    {form && <form ref={editor} className="panel pm-editor" onSubmit={save}><header className="pm-editor-header"><h3>{form._id ? 'Edit item' : 'Add item'}</h3><div className="pm-type" role="group" aria-label="Item type">{['product', 'service'].map(type => <button key={type} type="button" aria-pressed={form.itemType === type} disabled={busy || Boolean(form._id)} className={form.itemType === type ? 'active' : ''} onClick={() => { change('itemType', type); if (type === 'service') setTab('pricing'); }}>{type === 'product' ? 'Product' : 'Service'}</button>)}</div><button type="button" className="icon-button" disabled={busy} aria-label="Close item editor" onClick={() => setForm(null)}><X size={20} /></button></header>
      <fieldset disabled={busy} className="pm-fields"><div className="pm-details"><div className="pm-grid">{field('name', 'Item name *', 'text', { required: true, maxLength: 200 })}<CustomerCategoryFields items={categories} customer={form} loading={categoryLoading} error={categoryError} onRetry={loadCategories} onChange={values=>setForm(current=>({...current,...values}))}/>{field('hsn', form.itemType === 'service' ? 'SAC code' : 'Item HSN', 'text', { pattern: '[0-9]{0,8}', maxLength: 8 })}<div className="field-label">Unit<button type="button" className="button button-outline button-sm" onClick={() => setUnits(!units)}>Edit unit</button><small>1 {form.unit}{form.secondaryUnit ? ` = ${form.conversionFactor} ${form.secondaryUnit}` : ''}</small></div><label className="field-label">Description<textarea rows="2" maxLength="4000" value={form.specifications} onChange={e => change('specifications', e.target.value)} /></label><label className="field-label">Item code<div className="pm-code-input"><input aria-label="Item code" value={form.itemCode} maxLength="80" onChange={e => change('itemCode', e.target.value)} /><button className="button button-outline button-sm" type="button" aria-label="Assign item code automatically" onClick={() => change('itemCode', 'ITEM-' + crypto.randomUUID().slice(0, 8).toUpperCase())}><Sparkles size={14} aria-hidden="true" />Assign code</button></div></label>{field('make', 'Make / brand')}{field('model', 'Model')}</div><div className="pm-image">{image ? <span>{image.name}</span> : form.image?.url ? <img src={form.image.url} alt={form.name || 'Item'} /> : <Camera size={28} />}<label className="button button-outline button-sm">{form.image?.url || image ? 'Change image' : 'Add item image'}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => setImage(e.target.files?.[0] || null)} /></label>{(form.image?.url || image) && <button type="button" className="pm-text-button" onClick={() => { setImage(null); change('image', null); }}>Remove image</button>}</div></div>
      {form.itemType === 'product' && <ResourceEditor key={form._id || 'new-' + editorRevision} productId={form._id} form={form} change={change} onUploadState={setResourceUpload} />}
      {units && <div className="pm-unit-editor pm-grid">{field('unit', 'Primary unit *', 'text', { required: true, maxLength: 30 })}{field('secondaryUnit', 'Secondary unit', 'text', { maxLength: 30 })}{field('conversionFactor', 'Secondary units per primary unit', 'number', { min: 0.000001, required: true })}<p className="muted">Prices and stock use the primary unit.</p></div>}
      <div className="pm-tabs" role="tablist" aria-label="Item settings"><button type="button" role="tab" aria-selected={tab === 'pricing'} aria-controls="pm-pricing" onClick={() => setTab('pricing')}>Pricing</button>{form.itemType === 'product' && <button type="button" role="tab" aria-selected={tab === 'stock'} aria-controls="pm-stock" onClick={() => setTab('stock')}>Stock</button>}</div>
      <div id="pm-pricing" role="tabpanel" hidden={tab !== 'pricing'}>
        <div className="pm-pricing-cards">
          <section className="pm-pricing-card">
            <h4>Retail pricing</h4>
            {priceField('salePrice', 'Sale price (INR) *', 'salePriceIncludesTax')}
            <div className="pm-pricing-pair">
              {field('discount', 'Discount on sale price', 'number')}
              <label className="field-label">Discount type<select value={form.discountType} onChange={e => change('discountType', e.target.value)}><option value="percentage">Percentage</option><option value="amount">Amount (INR per unit)</option></select></label>
            </div>
          </section>
          <section className="pm-pricing-card">
            <h4>Wholesale pricing</h4>
            {priceField('wholesalePrice', 'Wholesale price (INR)', 'wholesalePriceIncludesTax')}
            {field('minWholesaleQty', `Minimum wholesale quantity (${form.unit})`, 'number')}
          </section>
          <section className="pm-pricing-card">
            <h4>Purchase pricing</h4>
            {priceField('purchasePrice', 'Purchase price (INR)', 'purchasePriceIncludesTax')}
          </section>
          <section className="pm-pricing-card">
            <h4>MRP and GST</h4>
            <div className="pm-pricing-pair">
              {field('mrp', 'MRP (INR)', 'number')}
              {field('tax', 'GST / tax rate (%)', 'number', { max: 100, required: true })}
            </div>
          </section>
        </div>
      </div>
      <div id="pm-stock" role="tabpanel" hidden={tab !== 'stock' || form.itemType === 'service'}><div className="pm-section"><h4>{form._id ? 'Current stock' : 'Opening stock'}</h4><div className="pm-grid">{field('stock', `${form._id ? 'Current' : 'Opening'} quantity (${form.unit})`, 'number', { required: true })}{field('batch', 'Batch')}{field('stockValuePrice', 'At price (INR)', 'number')}{field('stockAsOf', 'As of date', 'date')}{field('minStock', 'Minimum stock to maintain', 'number')}{field('stockLocation', 'Location')}</div></div></div></fieldset>
      {error && <div className="alert-error" role="alert">{error}</div>}<footer className="pm-footer"><button type="button" className="button button-outline button-sm" disabled={busy} onClick={() => setForm(null)}>Cancel</button><button type="submit" value="new" className="button button-outline button-sm" disabled={busy || resourceUpload}>Save & New</button><button type="submit" value="save" className="button button-primary button-sm" disabled={busy || resourceUpload}>{busy ? 'Saving…' : 'Save item'}</button></footer></form>}
    <div className="panel pm-catalogue"><div className="pm-list-heading"><h3>All items <small>{products.length}</small></h3><label className="pm-search"><Search size={17} /><input aria-label="Search products" placeholder="Search item, code, make or model" value={search} onChange={e => setSearch(e.target.value)} /></label><button className="icon-button" aria-label="Refresh products" onClick={() => onSaved().catch(e => setError(e.message))}><RefreshCw size={17} /></button></div>{!filtered.length ? <div className="sales-empty"><Package size={28} /><p>No matching items. Add an item or import your catalogue.</p></div> : <div className="table-scroll"><table><thead><tr><th>Item</th><th>Code / HSN</th><th>Sale price</th><th>Tax</th><th>Stock</th>{admin && <th>Action</th>}</tr></thead><tbody>{filtered.map(p => <tr key={p._id}><td><b>{p.name}</b>{!admin && <ResourceLinks id={p._id} resources={p} />}<small>{categories.find(category=>category._id===p.category)?.name || 'Uncategorised'}{p.subCategory ? ' / '+(categories.find(category=>category._id===p.subCategory)?.name || '') : ''}</small><small>{p.itemType === 'service' ? 'Service' : 'Product'} · {[p.make, p.model].filter(Boolean).join(' / ')}</small></td><td>{p.itemCode || '—'}<small>{p.hsn || '—'}</small></td><td>{money(p.salePrice ?? p.price)}<small>{p.salePriceIncludesTax ? 'With tax' : 'Without tax'}</small></td><td>{p.tax}%</td><td>{p.itemType === 'service' ? 'Not tracked' : <><b className={p.stock <= (p.minStock || 0) ? 'pm-low-stock' : ''}>{p.stock} {p.unit || 'NOS'}</b><small>{p.stockLocation || (p.stock <= (p.minStock || 0) ? 'Low stock' : '')}</small></>}</td>{admin && <td><button className="button button-outline button-sm" onClick={() => edit(p)}>Edit</button></td>}</tr>)}</tbody></table></div>}</div>
  </section>;
}
