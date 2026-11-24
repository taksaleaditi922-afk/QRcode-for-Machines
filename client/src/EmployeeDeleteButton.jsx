import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Trash2 } from 'lucide-react';
import { request } from './api.js';
import './employee-delete.css';

export default function EmployeeDeleteButton({ employee, token, onDeleted, disabled = false }) {
  const [confirm, setConfirm] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const trigger = useRef(null), dialog = useRef(null);
  useEffect(() => {
    if (!confirm || employee.systemAdmin) return;
    dialog.current?.querySelector('button')?.focus();
    const keydown = event => {
      if (event.key === 'Escape' && !busy) setConfirm(false);
      if (event.key === 'Tab') { const buttons = [...dialog.current.querySelectorAll('button:not(:disabled)')]; if (event.shiftKey && document.activeElement === buttons[0]) { event.preventDefault(); buttons.at(-1)?.focus(); } else if (!event.shiftKey && document.activeElement === buttons.at(-1)) { event.preventDefault(); buttons[0]?.focus(); } }
    };
    document.addEventListener('keydown', keydown);
    return () => { document.removeEventListener('keydown', keydown); trigger.current?.focus(); };
  }, [confirm, busy, employee.systemAdmin]);
  async function remove() {
    setBusy(true); setError('');
    try {
      await request(`/attendance/employees/${employee.role}/${employee._id}`, { method: 'DELETE', headers: token ? { Authorization: 'Bearer ' + token } : {} });
      setConfirm(false); onDeleted?.(employee);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  if (employee.systemAdmin) return null;
  return <span className="employee-delete-control"><button ref={trigger} type="button" className="employee-delete-button" aria-label={`Delete ${employee.name}`} title="Delete employee" disabled={disabled || busy} aria-expanded={confirm} onClick={() => { setConfirm(value => !value); setError(''); }}><Trash2 size={14} /></button>
    {confirm && createPortal(<div className="employee-delete-overlay" onClick={event => { if (event.target === event.currentTarget && !busy) setConfirm(false); }}><div ref={dialog} className="employee-delete-confirm" role="dialog" aria-modal="true" aria-label={`Confirm deleting ${employee.name}`}><b>Delete {employee.name}?</b><small>Sign-in will be disabled. Saved attendance and job history will be kept.</small>{error && <span className="alert-error" role="alert">{error}</span>}<span><button type="button" className="button button-outline button-sm" disabled={busy} onClick={() => setConfirm(false)}>Cancel</button><button type="button" className="button button-danger button-sm" disabled={busy} onClick={remove}>{busy ? 'Deleting…' : 'Delete'}</button></span></div></div>, document.body)}
  </span>;
}
