import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { request } from './api.js';

const types = ['Maintenance schedule', 'Periodic maintenance tips', 'Preventive maintenance guidelines', 'Service/repair manual', 'Spare parts manual', 'User manual'];
const lists = [['preInstallationChecklist', 'Pre-installation checklist'], ['packingList', 'Packing list']];
const presets = [6, 12, 24, 36];

export async function uploadResource(file, path = '/product-resources/upload', token) {
  const video = file.type.startsWith('video/');
  if (file.size > (video ? 30 : 10) * 1024 * 1024) throw new Error('File exceeds the upload size limit.');
  const body = new FormData();
  body.append('file', file);
  return request(path, { method: 'POST', body, headers: token ? { Authorization: 'Bearer ' + token } : undefined, signal: AbortSignal.timeout(120000) });
}

export function ResourceEditor({ form, change, productId, onUploadState }) {
  const [type, setType] = useState(types[0]);
  const [custom, setCustom] = useState(() => Boolean(form.warrantyMonths && !presets.includes(Number(form.warrantyMonths))));
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  async function upload(event, field) {
    const files = [...event.target.files];
    event.target.value = '';
    if (!files.length) return;
    setUploading(true);
    onUploadState(true);
    setError('');
    const documents = [...(form.documents || [])];
    try {
      if (field === 'documents' && documents.length + files.length > 40) throw new Error('Attach up to 40 documents.');
      for (const file of files) {
        const asset = await uploadResource(file);
        if (field === 'documents') documents.push({ ...asset, type });
        else change(field, asset);
      }
    } catch (failure) { setError(failure.message); }
    finally {
      if (field === 'documents') change(field, documents);
      setUploading(false);
      onUploadState(false);
    }
  }
  return <section className="pm-section form-stack">
    <h4>Product resources</h4>
    <div className="field-grid">
      <label className="field-label">Warranty period<select value={custom ? 'custom' : form.warrantyMonths || ''} onChange={event => {
        const value = event.target.value;
        setCustom(value === 'custom');
        change('warrantyMonths', value && value !== 'custom' ? Number(value) : null);
      }}><option value="">Select period</option><option value="6">6 months</option><option value="12">1 year</option><option value="24">2 years</option><option value="36">3 years</option><option value="custom">Custom</option></select></label>
      {custom && <label className="field-label">Custom warranty in months<input type="number" min={1} max={600} required value={form.warrantyMonths ?? ''} onChange={event => change('warrantyMonths', event.target.value ? Number(event.target.value) : null)} /></label>}
      <label className="field-label">Manufacturing date<input type="date" value={form.manufacturingDate || ''} onChange={event => change('manufacturingDate', event.target.value || null)} /></label>
    </div>
    {lists.map(([key, label]) => <label key={key} className="field-label">{label}<textarea rows={4} placeholder="One item per line" defaultValue={(form[key] || []).join('\n')} onChange={event => change(key, event.target.value.split('\n').map(value => value.trim()).filter(Boolean))} /></label>)}
    <label className="field-label">Video upload<input type="file" disabled={uploading} accept="video/mp4,video/webm" onChange={event => upload(event, 'video')} /></label>
    {form.video && <button type="button" onClick={() => change('video', null)}>Remove {form.video.name}</button>}
    <label className="field-label">Video URL<input type="url" value={form.videoUrl || ''} onChange={event => change('videoUrl', event.target.value || null)} /></label>
    <label className="field-label">Document type<select value={type} onChange={event => setType(event.target.value)}>{types.map(value => <option key={value}>{value}</option>)}</select></label>
    <label className="field-label">Attach PDF or image documents<input type="file" multiple disabled={uploading} accept="application/pdf,image/jpeg,image/png,image/webp" onChange={event => upload(event, 'documents')} /></label>
    {(form.documents || []).map(doc => <div key={doc.file} className="form-stack compact"><div>{doc.type} · {doc.name} <button type="button" disabled={uploading} onClick={() => change('documents', form.documents.filter(item => item.file !== doc.file))}>Remove</button></div>{doc.type === 'Maintenance schedule' && <label className="field-label">Valid until (optional)<input type="date" value={doc.validUntil || ''} disabled={uploading} onChange={event => change('documents', form.documents.map(item => item.file === doc.file ? { ...item, validUntil: event.target.value || null } : item))} /></label>}</div>)}
    {productId && <ResourceLinks id={productId} />}
    {uploading && <p role="status">Uploading files…</p>}
    {error && <p className="alert-error" role="alert">{error}</p>}
  </section>;
}

export function StaffProductResources({ token }) {
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [catalogue, setCatalogue] = useState(null);
  const [selected, setSelected] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    setCatalogue(null);
    setSelected('');
    request('/product-resources/catalogue?search=' + encodeURIComponent(search), {
      headers: { Authorization: 'Bearer ' + token }, signal: controller.signal
    }).then(setCatalogue).catch(error => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [token, search]);
  return <section className="panel form-stack">
    <h1>Product resources</h1>
    <form className="form-stack" onSubmit={event => { event.preventDefault(); setSearch(query.trim()); }}>
      <label className="field-label">Find a product<input type="search" value={query} maxLength={100} onChange={event => setQuery(event.target.value)} /></label>
      <button className="button button-outline button-sm">Search catalogue</button>
    </form>
    {error && <p className="alert-error" role="alert">{error}</p>}
    {catalogue && <label className="field-label">Product<select value={selected} onChange={event => setSelected(event.target.value)}>
      <option value="">{catalogue.items.length ? 'Select a product' : 'No matching products'}</option>
      {catalogue.items.map(item => <option key={item._id} value={item._id}>{item.name}{item.model ? ' · ' + item.model : ''}</option>)}
    </select></label>}
    {selected && <ResourceLinks key={selected} id={selected} token={token} />}
  </section>;
}

export function InstallationLists({ resources }) {
  return lists.map(([key, label]) => resources?.[key]?.length > 0 && <section key={key}><b>{label}</b><ul>{resources[key].map((item, index) => <li key={index}>{item}</li>)}</ul></section>);
}

export function ResourceLinks({ id, token, customer = false, resources: supplied }) {
  const [loaded, setLoaded] = useState(null);
  const [error, setError] = useState('');
  const [video, setVideo] = useState('');
  const path = '/product-resources/' + id;
  useEffect(() => {
    const controller = new AbortController();
    if (id && !supplied) request(path, { headers: token ? { Authorization: 'Bearer ' + token } : undefined, signal: controller.signal }).then(setLoaded).catch(error => {
      if (!controller.signal.aborted) setError(error.message);
    });
    return () => controller.abort();
  }, [id, token, supplied]);
  useEffect(() => () => { if (video) URL.revokeObjectURL(video); }, [video]);
  const resources = supplied || loaded;
  async function open(file, play = false) {
    setError('');
    try {
      const response = await request(path + '/files/' + encodeURIComponent(file.file), { headers: token ? { Authorization: 'Bearer ' + token } : undefined, signal: AbortSignal.timeout(120000) });
      const url = URL.createObjectURL(await response.blob());
      if (play) { setVideo(url); return; }
      const link = document.createElement('a');
      link.href = url;
      link.download = file.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (failure) { setError(failure.message); }
  }
  if (!resources && !error) return null;
  return <section className="form-stack compact">
    {!customer && resources?.warrantyMonths != null && <small>Catalogue warranty period {resources.warrantyMonths} months</small>}
    {!customer && resources?.manufacturingDate && <small>Manufacturing date {resources.manufacturingDate}</small>}
    {!customer && <InstallationLists resources={resources} />}
    {resources?.diagram?.documentId && <Link className="button button-outline button-sm" to={localStorage.getItem('vr1-active-role') === 'engineer' ? '/engineer/documents' : '/sales/documents'}>View product documents</Link>}
    {resources?.diagram?.file && <button type="button" className="button button-outline button-sm" onClick={() => open(resources.diagram)}>Download product diagram</button>}
    {resources?.documents?.some(file => file.documentId) && !resources?.diagram?.documentId && <Link className="button button-outline button-sm" to={localStorage.getItem('vr1-active-role') === 'engineer' ? '/engineer/documents' : '/sales/documents'}>View product documents</Link>}
    {resources?.documents?.filter(file => file.file).map(file => <button type="button" className="button button-outline button-sm" key={file.file} onClick={() => open(file)}>{file.type} · {file.name}</button>)}
    {resources?.video && <button type="button" className="button button-outline button-sm" onClick={() => open(resources.video, true)}>Play product video</button>}
    {video && <video controls src={video} style={{ maxWidth: '100%' }} />}
    {resources?.videoUrl && <a href={resources.videoUrl} target="_blank" rel="noreferrer">Open product video</a>}
    {error && <p className="alert-error" role="alert">{error}</p>}
  </section>;
}
