import { useEffect, useState } from 'react';
import { Autocomplete, TextField } from '@mui/material';
import { request } from './api.js';
const split = value => [...new Map(String(value || '').split(/[,;\n]+/).map(v=>v.trim()).filter(Boolean).map(v=>[v.toLocaleLowerCase('en-IN'),v])).values()];
export default function CompetitorBrandField({ value, onChange, token, disabled }) {
 const [brands,setBrands]=useState([]),[error,setError]=useState('');
 useEffect(()=>{const controller=new AbortController();request('/competitor-brands',{headers:{Authorization:'Bearer '+token},signal:controller.signal}).then(data=>setBrands(data.items.map(item=>item.name))).catch(e=>{if(!controller.signal.aborted)setError(e.message);});return()=>controller.abort();},[token]);
 return <Autocomplete multiple freeSolo options={brands} value={split(value)} disabled={disabled} onChange={(_event,values)=>onChange(split(values.join(', ')).join(', '))} filterSelectedOptions renderInput={params=><TextField {...params} label="Competitor equipment / brands" placeholder="Search or type a brand and press Enter" helperText={error ? 'Brand list unavailable. You can still enter a brand.' : undefined} />} />;
}
