import { useState } from 'react';
import { CalendarDays, ChevronDown, ChevronRight, RefreshCw, Search } from 'lucide-react';
import AttendanceCalendar from './AttendanceCalendar.jsx';
import EmployeeDeleteButton from './EmployeeDeleteButton.jsx';

export default function AttendanceRoster({ employees, profiles, items, month, setMonth, busy, refresh, onSelect, onDeleted, token, expanded, setExpanded }) {
  const [search, setSearch] = useState('');
  const filtered = employees.filter(employee => employee.name.toLowerCase().includes(search.trim().toLowerCase()));
  return <section className="panel attendance-roster">
    <div className="attendance-roster-heading"><div><h2>Employee attendance</h2><p>{employees.length} {employees.length === 1 ? 'employee' : 'employees'} · Open an employee to review their month</p></div><div className="attendance-roster-tools"><label className="attendance-roster-month"><CalendarDays size={14} /><input aria-label="Attendance month" type="month" value={month} onChange={e => { if (e.target.value) setMonth(e.target.value); }} /></label><button type="button" className="employee-delete-button" title="Refresh attendance" aria-label="Refresh attendance" disabled={busy} onClick={refresh}><RefreshCw size={14} /></button></div></div>
    <label className="attendance-roster-search"><Search size={14} /><input aria-label="Search employees" placeholder="Find an employee" value={search} onChange={e => setSearch(e.target.value)} /></label>
    <div className="attendance-roster-list">{filtered.map(employee => {
      const rows = items.filter(item => String(item.engineer) === String(employee._id));
      const present = rows.filter(row => ['present', 'working', 'on-break'].includes(row.status)).length;
      const absent = rows.filter(row => row.status === 'absent').length;
      const profile = profiles.find(profile => String(profile.employee) === String(employee._id));
      const open = expanded === String(employee._id);
      return <article className="attendance-roster-person" key={employee._id}>
        <div className="attendance-roster-row"><button type="button" className="attendance-roster-open" onClick={() => setExpanded(open ? '' : String(employee._id))} aria-expanded={open} aria-label={`View ${employee.name} attendance`}><span className="attendance-roster-avatar">{employee.name?.slice(0, 1).toUpperCase()}</span><span><b>{employee.name}</b><small>{employee.role === 'sales' ? 'Salesperson' : 'Engineer'}{profile?.department ? ` · ${profile.department}` : ''}</small></span></button><div className="attendance-roster-counts"><span title="Present days"><i className="attendance-roster-present" />{present}<small> present</small></span><span title="Absent days"><i className="attendance-roster-absent" />{absent}<small> absent</small></span></div><button type="button" className="attendance-roster-view" onClick={() => setExpanded(open ? '' : String(employee._id))} aria-label={open ? `Hide ${employee.name} attendance` : `Open ${employee.name} calendar`}>{open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</button><EmployeeDeleteButton employee={employee} token={token} disabled={busy} onDeleted={onDeleted} /></div>
        {open && <div className="attendance-roster-calendar"><AttendanceCalendar month={month} items={rows} onSelect={onSelect} /></div>}
      </article>;
    })}{!filtered.length && <p className="empty-state">{employees.length ? 'No employees match your search.' : 'No active employees yet.'}</p>}</div>
  </section>;
}
