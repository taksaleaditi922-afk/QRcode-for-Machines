import CustomerDirectory from './CustomerDirectory.jsx';
export default function CustomersPage({ user }) {
  return <div className="data-page"><div className="page-heading"><div><span className="eyebrow">CUSTOMER MASTER</span><h1>Customers</h1><p>Sales contacts and registered machine customers in one shared directory.</p></div></div><CustomerDirectory token={localStorage.getItem('nexus-token')} role={user.role} /></div>;
}
