import BrandLogo from '../BrandLogo.jsx';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { request } from '../api.js';
import FieldAppShell from '../FieldAppShell.jsx';
import CustomerVerification from './CustomerVerification.jsx';
import ScanDetails from './ScanDetails.jsx';
import LinkQR from './LinkQR.jsx';
import { staffSession } from './scan-session.js';
import './qr.css';
export default function QRScanPage(){
 const {code}=useParams();const [session,setSession]=useState(()=>new URLSearchParams(location.search).get('as')==='customer'?null:staffSession());
 const [customerToken,setCustomerToken]=useState(()=>sessionStorage.getItem('qr-customer:'+code));const [data,setData]=useState(null);const [error,setError]=useState('');const [customers,setCustomers]=useState([]);const [selected,setSelected]=useState('');const [revision,setRevision]=useState(0);
 const token=session?.token||customerToken;
 useEffect(()=>{setData(null);setError('');if(!token)return;const controller=new AbortController();const path=session?`/customer-qr/${code}/scan`:`/scan/${code}/me`;request(path,{headers:{Authorization:`Bearer ${token}`},signal:controller.signal}).then(setData).catch(e=>{if(controller.signal.aborted)return;setError(e.message);if(e.status===401||e.status===403){if(session){localStorage.removeItem(session.prefix+'-token');setSession(null);}else{sessionStorage.removeItem('qr-customer:'+code);setCustomerToken(null);}}});return()=>controller.abort();},[code,token,Boolean(session),revision]);
 useEffect(()=>{const refresh=()=>setRevision(n=>n+1);window.addEventListener('qr-link:changed',refresh);return()=>window.removeEventListener('qr-link:changed',refresh);},[]);
 useEffect(()=>{if(!data?.canLink||session?.role!=='engineer')return;const c=new AbortController();request('/field/customers',{headers:{Authorization:`Bearer ${token}`},signal:c.signal}).then(r=>setCustomers(r.items)).catch(e=>{if(!c.signal.aborted)setError(e.message);});return()=>c.abort();},[data?.canLink,session?.role,token]);
 const changeIdentity=()=>{sessionStorage.removeItem('qr-customer:'+code);setSession(null);setCustomerToken(null);setData(null);setError('');};
 const logout=()=>{if(session){localStorage.removeItem(session.prefix+'-token');localStorage.removeItem(session.prefix+'-user');}changeIdentity();};
 const content=<>{error&&<div className="alert-error" role="alert">{error}</div>}{!token?<section className="panel qr-management"><CustomerVerification code={code} onVerified={value=>{sessionStorage.setItem('qr-customer:'+code,value);setCustomerToken(value);setError('');}}/></section>:!data?<p role="status">Checking QR…</p>:data.customer?<>{session&&<p className="qr-scan-code">{data.code}</p>}<ScanDetails data={data} customerView={!session} token={token}/></>:<section className="panel qr-management"><span className="eyebrow">{data.code}</span><h1>{data.status==='deactivated'?'QR deactivated':'Not assigned'}</h1>{data.canLink&&session?.role==='engineer'?<><p>Select the customer you are installing for, then link this QR with your GPS location.</p><label className="field-label">Customer<select value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Select customer</option>{customers.map(c=><option key={c.recordType+c._id} value={c.recordType+':'+c._id}>{c.name} · {c.mobile}</option>)}</select></label>{selected&&<LinkQR key={selected} initialCode={code} customer={customers.find(c=>c.recordType+':'+c._id===selected)} token={token}/>}</>:<p>{data.status==='deactivated'?'Contact your administrator about this sticker.':'This QR has not been linked to a customer.'}</p>}{session?.role==='admin'&&<Link className="button button-outline" to="/admin/customer-qr">Manage QR codes</Link>}</section>}{token&&<button className="button button-outline" onClick={changeIdentity}>Use a different identity</button>}</>;
 if(session&&['engineer','sales'].includes(session.role))return <FieldAppShell role={session.role} active="customers" onLogout={logout}>{content}</FieldAppShell>;
 return <div className="qr-access-page"><header className="qr-page-header"><Link to="/start" aria-label="Customer portal home"><BrandLogo /></Link><span>QR access</span></header><main className="qr-access-content">{content}</main></div>;
}
