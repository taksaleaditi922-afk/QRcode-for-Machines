import { useEffect, useId, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { request } from './api.js';
import { groupInstallationMachines } from './installation-groups.js';
import './sales-handoffs.css';
const personId = value => typeof value === 'object' ? value?._id || '' : value || '';
const isInstalled = machine => machine.status === 'installed' || machine.installationStatus === 'Installed';
const machineEngineer = (machine, order) => machine.assignedEngineer || order.engineer;
function MachineAssignment({ group, order, engineers, token, onAssigned }) {
  const engineerFieldId = useId();
  const eligible = group.machines.filter(machine => !isInstalled(machine));
  const currentIds = [...new Set(eligible.map(machine => personId(machineEngineer(machine, order))).filter(Boolean))];
  const selectedEngineer = currentIds.length === 1 && eligible.every(machine => personId(machineEngineer(machine, order)) === currentIds[0]) ? currentIds[0] : '';
  const [selected, setSelected] = useState(selectedEngineer), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const installedCount = group.machines.length - eligible.length;
  const inProgressCount = eligible.filter(machine => machine.installationStatus === 'In progress').length;
  const assignedCount = eligible.filter(machine => personId(machineEngineer(machine, order))).length;
  const pendingCount = eligible.filter(machine => machine.installationStatus !== 'In progress' && personId(machineEngineer(machine, order))).length;
  const unassignedCount = eligible.length - assignedCount;
  const unitCount = group.machines.length;
  useEffect(() => { setSelected(selectedEngineer); }, [selectedEngineer, group.machines.map(machine => machine._id).join(',')]);
  async function assign(event) {
    event.preventDefault(); if (!selected || busy) return;
    setBusy(true);setError('');setNotice('');
    const results = await Promise.allSettled(eligible.map(machine => request('/sales/orders/' + order._id + '/machines/' + machine._id + '/assign', {method:'POST', headers:{Authorization:'Bearer '+token}, body:JSON.stringify({engineer:selected})})));
    const succeeded = results.filter(result => result.status === 'fulfilled').length;
    const failed = results.find(result => result.status === 'rejected');
    let refreshError = '';
    try { await onAssigned?.(); } catch (refreshFailure) { refreshError = refreshFailure.message; }
    if (failed || refreshError) {
      setError(`${succeeded} of ${eligible.length} machines assigned.${failed ? ` ${failed.reason.message}` : ''}${refreshError ? ` Could not refresh the order: ${refreshError}` : ''}`);
    } else {
      setNotice(`Engineer assigned to ${succeeded} ${succeeded === 1 ? 'machine' : 'machines'}.`);
    }
    setBusy(false);
  }
  const status = !eligible.length ? 'Installed' : inProgressCount ? 'In progress' : assignedCount ? assignedCount === eligible.length ? 'Assigned' : 'Partially assigned' : 'Unassigned';
  return <section className="handoff-machine"><div className="handoff-machine-heading"><div><b>{group.productType}{group.model ? ' - ' + group.model : ''}</b><small className="handoff-machine-count">{unitCount} {unitCount === 1 ? 'machine' : 'machines'}{pendingCount ? ` · ${pendingCount} assigned` : ''}{inProgressCount ? ` · ${inProgressCount} in progress` : ''}{unassignedCount ? ` · ${unassignedCount} unassigned` : ''}{installedCount ? ` · ${installedCount} installed` : ''}</small></div><span className="role-pill">{status}</span></div>
    {!eligible.length ? <p className="muted">Installation completed.</p> : (
      <form className="order-assignment" onSubmit={assign}>
        <div className="order-assignment-heading">
          <label htmlFor={engineerFieldId}>Installation engineer</label>
          <small id={engineerFieldId + '-scope'}>Applies to {eligible.length} {eligible.length === 1 ? 'machine' : 'machines'}</small>
        </div>
        <div className="order-assignment-controls">
          <select id={engineerFieldId} aria-describedby={engineerFieldId + '-scope'} required value={selected} disabled={busy || !engineers.length} onChange={event => setSelected(event.target.value)}>
            <option value="">Choose engineer</option>
            {selectedEngineer && !engineers.some(engineer => engineer._id === selectedEngineer) && (
              <option value={selectedEngineer} disabled>{eligible.find(machine => personId(machineEngineer(machine, order)) === selectedEngineer)?.assignedEngineer?.name || order.engineer?.name || 'Previous engineer'} (inactive)</option>
            )}
            {engineers.map(engineer => <option key={engineer._id} value={engineer._id}>{engineer.name}{engineer.mobile ? ' · ' + engineer.mobile : ''}</option>)}
          </select>
          <button className="button button-primary button-sm" type="submit" disabled={busy || !selected || selected === selectedEngineer}>
            {busy ? 'Assigning…' : assignedCount ? 'Reassign engineer' : 'Assign engineer'}
          </button>
        </div>
      </form>
    )}
    {error && <div className="alert-error" role="alert">{error}</div>}
    {notice && <div className="order-assignment-success" role="status"><CheckCircle2 size={16} aria-hidden="true" />{notice}</div>}
  </section>;
}
export default function OrderHandoffs({ orders, token, onAssigned }) {
  const [engineers,setEngineers]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[attempt,setAttempt]=useState(0);
  const location=useLocation(),quotation=new URLSearchParams(location.search).get('quotation');
  const visible=quotation?orders.filter(order=>String(personId(order.quotation))===quotation):orders;
  useEffect(()=>{const controller=new AbortController();setLoading(true);setError('');request('/engineers',{headers:{Authorization:'Bearer '+token},signal:controller.signal}).then(data=>{if(!controller.signal.aborted)setEngineers(data.items.filter(engineer=>engineer.active&&!engineer.deletedAt));}).catch(error=>{if(!controller.signal.aborted)setError(error.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});return()=>controller.abort();},[token,attempt]);
  return <section className="panel sales-panel"><div className="field-section-heading"><div><h2>Installation handoff &amp; engineer assignment</h2><p className="muted">Assign an active engineer to each machine. Assigned orders stay here so you can track progress.</p></div>{quotation&&<Link className="button button-outline button-sm" to="/admin/sales/orders">View all orders</Link>}</div>
    {loading&&<p role="status">Loading engineers...</p>}{error&&<div className="alert-error" role="alert">{error} <button type="button" className="button button-outline button-sm" onClick={()=>setAttempt(n=>n+1)}>Retry</button></div>}{!loading&&!error&&!engineers.length&&<p className="info-note">Add an active engineer in <Link to="/admin/service/team">Team members</Link> before assigning an installation.</p>}
    {visible.map(order=><article className="sales-order" key={order._id}><h3>{order.quotation?.number || order.number} - {order.customer?.name || 'Customer'}</h3><p>{order.customer?.address} - {order.status}</p>{order.extendedWarranty === true && <p className="info-note">Extended warranty applies to the machines in this order.</p>}{order.missingMachineCount>0&&<div className="sales-message" role="alert">A machine record is missing for this order. Contact admin to restore it.</div>}{groupInstallationMachines(order.machines||[]).map(group=><MachineAssignment key={group.key} group={group} order={order} engineers={engineers} token={token} onAssigned={onAssigned}/>)}{!order.machines?.length&&!order.missingMachineCount&&<p className="muted">Service-only order. No machine installation is required.</p>}</article>)}
    {!visible.length&&<div className="sales-empty"><p>{quotation?'No installation order was found for this quotation.':'No installation orders yet. Create an order from a saved quotation, then assign its engineer here.'}</p><Link className="button button-outline button-sm" to="/admin/sales/quotations">Open quotations</Link></div>}
  </section>;
}
