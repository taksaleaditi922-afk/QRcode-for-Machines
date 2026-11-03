import CustomerImport from './CustomerImport.jsx';
import { useState } from 'react';
﻿import CustomerDirectory from './CustomerDirectory.jsx';
export default function CustomersPage({ user }) {
  const [revision, setRevision] = useState(0);
  return <div className="data-page"><div className="page-heading"><div><span className="eyebrow">CUSTOMER MASTER</span><h1>Customers</h1><p>Sales contacts and registered machine customers in one shared directory.</p></div></div>{user.role === 'admin' && <CustomerImport onImported={() => setRevision(value => value + 1)} />}<CustomerDirectory key={revision} token={localStorage.getItem('nexus-token')} role={user.role} /></div>;
}
