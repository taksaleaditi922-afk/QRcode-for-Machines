import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { request } from './api.js';
export default function ReportEvidence() {
 const { type,id,kind }=useParams();const [file,setFile]=useState(''),[mime,setMime]=useState(''),[error,setError]=useState('');
 useEffect(()=>{let active=true,url='';async function load(){
  if(!localStorage.getItem('nexus-token')){setError('Sign in as an authorized staff member, then reopen this link.');return;}
  if(!/^[a-f0-9]{24}$/i.test(id))throw new Error('Invalid report.');
  let path;
  if(['installation','service'].includes(type)&&['engineer','customer'].includes(kind))path=`/report-exports/${type}/${id}/signature/${kind}`;
  else if(type==='installation'&&kind==='certificate')path=`/product-resources/installation-certificate/${id}`;
  else if(type==='installation'&&kind==='proof')path=`/product-resources/installation-proof/${id}`;
  else if(type==='service'&&kind==='video')path=`/tickets/${id}/video`;
  else throw new Error('Evidence not available.');
  const response=await request(path);const blob=await response.blob();url=URL.createObjectURL(blob);if(active){setFile(url);setMime(blob.type);}
 }load().catch(e=>{if(active)setError(e.message);});return()=>{active=false;if(url)URL.revokeObjectURL(url);};},[type,id,kind]);
 return <main style={{maxWidth:850,margin:'40px auto',padding:24}}><h1>Report evidence</h1>{error&&<p role="alert">{error} <Link to="/login">Staff sign in</Link></p>}{!file&&!error&&<p role="status">Loading evidence...</p>}{file&&(mime.startsWith('image/')?<img src={file} alt="Report evidence" style={{maxWidth:'100%'}}/>:mime.startsWith('video/')?<video src={file} controls style={{maxWidth:'100%'}}/>:<a href={file} download>Download evidence</a>)}</main>;
}
