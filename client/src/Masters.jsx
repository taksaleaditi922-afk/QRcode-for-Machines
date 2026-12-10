import CompetitorBrandMaster from './CompetitorBrandMaster.jsx';
import { useEffect, useState } from 'react';
import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { Alert, Box, Tab, Tabs, Typography } from '@mui/material';
import { useLocation } from 'react-router-dom';
import ProductMaster from './ProductMaster.jsx';
import CustomerCategories from './CustomerCategories.jsx';
import DiscountMaster from './DiscountMaster.jsx';
import { request } from './api.js';
export default function Masters(){
  const [products,setProducts]=useState([]),[error,setError]=useState('');const location=useLocation();
  async function load(){const result=await request('/sales/products');setProducts(result.items);}
  useEffect(()=>{load().catch(e=>setError(e.message));},[]);
  const tabs=[['products','Products'],['product-categories','Product categories'],['customer-categories','Customer categories'],['competitor-brands','Competitor brands'],['discounts','Discounts']];
  const active=tabs.find(([key])=>location.pathname.endsWith('/'+key))?.[0]||'products';
  return <Box><Typography variant="overline" color="primary">ADMINISTRATION</Typography><Typography variant="h4" fontWeight={700}>Masters</Typography><Typography color="text.secondary" sx={{mt:1}}>Manage the shared catalogue, categories and discount rules in one place.</Typography><Tabs value={active} variant="scrollable" scrollButtons="auto" sx={{my:2,borderBottom:1,borderColor:'divider'}}>{tabs.map(([key,label])=><Tab key={key} value={key} label={label} component={NavLink} to={'/admin/masters/'+key}/>)}</Tabs>{error&&<Alert severity="error">{error}</Alert>}<Routes><Route index element={<Navigate to="products" replace/>}/><Route path="products" element={<ProductMaster products={products} request={request} admin onSaved={load}/>}/><Route path="product-categories" element={<CustomerCategories key="product" product/>}/><Route path="customer-categories" element={<CustomerCategories key="customer"/>}/><Route path="competitor-brands" element={<CompetitorBrandMaster/>}/><Route path="discounts" element={<DiscountMaster/>}/><Route path="*" element={<Navigate to="/admin/masters/products" replace/>}/></Routes></Box>;
}
