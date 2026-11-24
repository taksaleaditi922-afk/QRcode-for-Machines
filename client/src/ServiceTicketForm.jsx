import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { ArrowRight, Smartphone } from 'lucide-react';
import { request, uploadImage } from './api.js';
import './service-ticket.css';

export default function ServiceTicketForm({ onSubmit, busy, error, uploadToken, onBack, machine }) {
  const [products, setProducts] = useState([]), [selected, setSelected] = useState(machine?._id ? [String(machine._id)] : []);
  const [loading, setLoading] = useState(true), [loadError, setLoadError] = useState(''), [attempt, setAttempt] = useState(0);
  const [photo, setPhoto] = useState(null), [uploading, setUploading] = useState(false), [uploadError, setUploadError] = useState('');
  const submissionKey = useRef(crypto.randomUUID());
  const [clock, setClock] = useState(() => new Date());
  const form = useForm({ defaultValues: { issueCategory: 'Not starting', description: '', errorCode: '', priority: 'Medium' } });
  useEffect(() => { const interval = setInterval(() => setClock(new Date()), 1000); return () => clearInterval(interval); }, []);
  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setLoadError('');
    request('/tickets/products' + (machine?._id ? '?machineId=' + encodeURIComponent(machine._id) : ''), { headers: { Authorization: 'Bearer ' + uploadToken }, signal: controller.signal }).then(data => {
      if (controller.signal.aborted) return;
      setProducts(data.items); setSelected(current => current.filter(id => data.items.some(product => String(product._id) === id)));
    }).catch(e => { if (!controller.signal.aborted) setLoadError(e.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [uploadToken, attempt]);
  async function submit(values) {
    setUploadError('');
    if (!selected.length) { setUploadError('Tick at least one product that has a problem.'); return; }
    if (selected.length > 25) { setUploadError('Select up to 25 products per request.'); return; }
    setUploading(true);
    try { await onSubmit({ ...values, affectedMachineIds: selected, photos: photo ? [await uploadImage(photo, uploadToken)] : [] }, { idempotencyKey: submissionKey.current }); }
    catch (e) { setUploadError(e.message); }
    finally { setUploading(false); }
  }
  return <div className="flow-wrap"><button type="button" className="text-back" onClick={onBack}>← Back to machine</button><div className="flow-heading"><span className="step-counter">SERVICE REQUEST</span><strong>How can we help?</strong></div><p className="muted">Select the products that need help and describe the problem.</p>
    <form className="form-stack compact" onSubmit={form.handleSubmit(submit)}>
      <div className="field-grid"><label className="field-label">Request date (IST)<input readOnly value={clock.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' })} /></label><label className="field-label">Request time (IST)<input readOnly value={clock.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit' })} /></label></div><small className="muted">The exact date and time are recorded automatically when you submit.</small>
      <fieldset className="service-product-picker" disabled={busy || uploading || loading}><legend>Which products have a problem?</legend>{loading ? <p role="status">Loading your products…</p> : loadError ? <p className="alert-error" role="alert">{loadError}</p> : !products.length ? <p>No installed products are linked to this account.</p> : products.map(product => <label className="service-product-option" key={product._id}><input type="checkbox" checked={selected.includes(String(product._id))} onChange={e => setSelected(current => e.target.checked ? [...current, String(product._id)] : current.filter(id => id !== String(product._id)))} /><span><b>{product.productType || 'Machine'}</b><small>Product no.: {product.serialNumber || 'Not recorded'}</small><small>Model: {product.model || 'Not recorded'}</small></span></label>)}</fieldset>
      {loadError && <button type="button" className="button button-outline" onClick={() => setAttempt(value => value + 1)}>Retry loading products</button>}
      <label className="field-label">Nature of the problem<select {...form.register('issueCategory', { required: true })}><option>Error code</option><option>Not starting</option><option>Noise</option><option>Performance</option><option>Other</option></select></label>
      <label className="field-label">Describe the problem<textarea {...form.register('description', { required: 'Please add a short description.', minLength: { value: 5, message: 'Please add a little more detail.' }, maxLength: 3000 })} rows="4" placeholder="When did it start? What have you noticed?" /><small className="field-error">{form.formState.errors.description?.message}</small></label>
      <div className="field-grid"><label className="field-label">Error code <span className="optional">IF SHOWN</span><input {...form.register('errorCode')} placeholder="e.g. E-104" /></label><label className="field-label">Priority<select {...form.register('priority')}><option>Low</option><option>Medium</option><option>High</option></select></label></div>
      <label className="field-label upload-label"><span><Smartphone size={17} /> Add a photo <span className="optional">OPTIONAL</span></span><input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={e => setPhoto(e.target.files?.[0] || null)} /><small>Photos are resized on your phone before upload.</small></label>
      {(error || uploadError) && <div className="alert-error" role="alert">{error || uploadError}</div>}<button className="button button-primary button-full sticky-submit" disabled={busy || uploading || loading || Boolean(loadError) || !products.length}>{busy || uploading ? 'Submitting request…' : 'Submit service request'} <ArrowRight size={17} /></button>
    </form>
  </div>;
}
