import CustomerMachines from './CustomerMachines.jsx';
import CustomerImport from './CustomerImport.jsx';
import CustomerPurchases from './CustomerPurchases.jsx';
import CustomerQRCodes from './CustomerQRCodes.jsx';
import { useState } from 'react';
﻿import CustomerDirectory from './CustomerDirectory.jsx';
export default function CustomersPage({ user }) {
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState(null);
  const updateCustomer = customer => setSelected(current => current?._id === customer._id ? customer : current);
  return <div className="data-page"><div className="page-heading"><div><span className="eyebrow">CUSTOMER MASTER</span><h1>Customers</h1><p>Sales contacts and registered machine customers in one shared directory.</p></div></div>{user.role === 'admin' && <CustomerImport onImported={() => setRevision(value => value + 1)} />}<CustomerDirectory key={revision} token={localStorage.getItem('nexus-token')} role={user.role} onSelect={setSelected} />{selected?._id && <CustomerMachines customer={selected} token={localStorage.getItem('nexus-token')} admin={user.role === 'admin'} />}{user.role === 'admin' && selected?._id && selected.recordType === 'crm' && <><CustomerPurchases customer={selected} token={localStorage.getItem('nexus-token')} onSaved={updateCustomer} /><CustomerQRCodes customer={selected} token={localStorage.getItem('nexus-token')} /></>}</div>;
}
