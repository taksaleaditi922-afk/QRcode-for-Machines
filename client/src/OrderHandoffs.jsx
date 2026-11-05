import './sales-handoffs.css';

export default function OrderHandoffs({ orders }) {
  return <section className="panel sales-panel">
    <h2>Installation handoff</h2>
    <p className="muted">Approved quotation orders and installation progress.</p>
    {orders.map(order => <article className="sales-order" key={order._id}>
      <h3>{order.number} · {order.customer?.name}</h3>
      <p>{order.customer?.address} · {order.status}</p>
      {order.missingMachineCount > 0 && <div className="sales-message" role="alert">A machine record is missing for this order. The order is retained; contact admin to restore it.</div>}
      {!order.machines.length && !order.missingMachineCount && <p className="muted">Service-only order. No machine installation is required.</p>}
    </article>)}
    {!orders.length && <div className="sales-empty"><p>Approved quotation orders will appear here.</p></div>}
  </section>;
}
