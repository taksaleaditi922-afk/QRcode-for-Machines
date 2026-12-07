import { useEffect, useState } from 'react';
import { Alert, Autocomplete, Box, Button, Checkbox, Chip, Divider, FormControlLabel, LinearProgress, MenuItem, Paper, Stack, Tab, Tabs, TextField, Typography } from '@mui/material';
import { request } from './api.js';

const salesDefaults = ['view', 'create', 'edit', 'export'];
const accessLabels = { hidden: 'Hidden', view: 'View-only', edit: 'Editable' };

export default function AccessControl() {
  const [data, setData] = useState(null);
  const [scope, setScope] = useState('department');
  const [departmentId, setDepartmentId] = useState('');
  const [employee, setEmployee] = useState(null);
  const department = data?.departments.find(item => item.id === departmentId) || data?.departments[0] || null;
  const target = scope === 'department' ? department && 'department/' + encodeURIComponent(department.id) : employee && 'user/' + employee._id;
  const [policy, setPolicy] = useState(null);
  const [salesPermissions, setSalesPermissions] = useState(null);
  const [audit, setAudit] = useState(null);
  const [auditOpen, setAuditOpen] = useState(false);
  const [auditLoading, setAuditLoading] = useState(false);
  const [filters, setFilters] = useState({ actor: '', employee: '', from: '', to: '', action: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  async function loadAudit() {
    const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
    query.set('includePermissions', 'true');
    setAuditLoading(true);
    try { setAudit((await request('/sales/audit?' + query)).items); }
    finally { setAuditLoading(false); }
  }
  useEffect(() => {
    request('/access-control').then(setData).catch(error => setError(error.message));
    request('/sales/roles').then(data => setSalesPermissions(data.items.find(item => item.name === 'sales')?.permissions || salesDefaults)).catch(error => setError(error.message));
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setPolicy(null);
    if (!target) return;
    request('/access-control/policy/' + target, { signal: controller.signal }).then(setPolicy).catch(error => {
      if (!controller.signal.aborted) setError(error.message);
    });
    return () => controller.abort();
  }, [target]);
  async function save(action, message) {
    setBusy(true);
    setError('');
    setNotice('');
    try { await action(); setNotice(message); if (auditOpen) await loadAudit(); else setAudit(null); }
    catch (error) { setError(error.message); }
    finally { setBusy(false); }
  }
  const change = (feature, mode) => save(async () => {
    const path = '/access-control/policy/' + target;
    await request(path, { method: 'PUT', body: JSON.stringify({ feature, mode }) });
    setPolicy(await request(path));
  }, 'Staff access updated.');
  const features = data?.catalogue.filter(item => policy?.defaults[item.key] !== 'hidden') || [];
  return <Box component="section" sx={{ maxWidth: 1000, mx: 'auto', minWidth: 0 }}>
    <Stack spacing={2}>
    <Typography variant="h5" component="h2" fontWeight={700}>Access &amp; audit</Typography>
    {error && <Alert severity="error">{error}</Alert>}
    {notice && <Alert severity="success">{notice}</Alert>}
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 2.5 }, borderRadius: 2 }}>
      <Typography variant="subtitle1" component="h3" fontWeight={700}>Staff workflow access</Typography>
      <Tabs value={scope} onChange={(_, value) => { setPolicy(null); setScope(value); }} aria-label="Permission scope" sx={{ borderBottom: 1, borderColor: 'divider', mb: 2 }}>
        <Tab value="department" label="Departments" disabled={busy} />
        <Tab value="user" label="Individuals" disabled={busy} />
      </Tabs>
      <Box sx={{ maxWidth: 480 }}>
      {scope === 'department' ? <Autocomplete options={data?.departments || []} value={department} disableClearable disabled={!data?.departments.length || busy} getOptionLabel={item => item.name} isOptionEqualToValue={(a, b) => a.id === b.id}
        onChange={(_, item) => { setPolicy(null); setDepartmentId(item.id); }} renderInput={params => <TextField {...params} label="Department" helperText={department ? department.count + (department.count === 1 ? ' active employee' : ' active employees') : 'No active departments'} />} />
        : <Autocomplete options={data?.employees || []} value={employee} disabled={busy} groupBy={item => item.department} getOptionLabel={item => item.name} isOptionEqualToValue={(a, b) => a._id === b._id}
          onChange={(_, item) => { setPolicy(null); setEmployee(item); }} renderInput={params => <TextField {...params} label="Employee" helperText={employee ? 'Inherits from ' + employee.department + '. Change a setting to give this person an override.' : 'Search for an employee by name.'} />} />}
      </Box>
      {target && !policy && !error && <LinearProgress sx={{ mt: 2 }} />}
    </Paper>
    {policy && ['Attendance', 'Sales', 'Expenses', 'Other workflows'].map(group => {
      const items = features.filter(item => (item.group || 'Other workflows') === group);
      if (!items.length) return null;
      return <Paper key={group} variant="outlined" sx={{ overflow: 'hidden', borderRadius: 2 }}>
        <Box sx={{ px: { xs: 2, sm: 2.5 }, py: 1.25, bgcolor: 'background.default', borderBottom: 1, borderColor: 'divider' }}>
          <Typography component="h4" variant="subtitle2" fontWeight={700}>{group}</Typography>
        </Box>
        <Stack divider={<Divider />}>{items.map(item => <Box key={item.key} sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'minmax(0, 1fr) 220px' }, alignItems: 'center', columnGap: 3, rowGap: 1, px: { xs: 2, sm: 2.5 }, py: 1.25 }}>
          <Stack spacing={0.5} alignItems="flex-start" sx={{ minWidth: 0 }}>
            <Typography variant="body2">{item.label}</Typography>
            {policy.permissions[item.key] && <Chip label={scope === 'user' ? 'Individual override' : 'Department policy'} size="small" color="primary" variant="outlined" />}
          </Stack>
          <TextField select size="small" disabled={busy} value={policy.permissions[item.key] || 'inherit'} onChange={event => change(item.key, event.target.value)} slotProps={{ select: { inputProps: { 'aria-label': item.label } } }}>
            <MenuItem value="inherit">{scope === 'user' ? 'Inherit · ' + accessLabels[policy.inherited?.[item.key]] : 'Use role defaults'}</MenuItem>
            <MenuItem value="hidden">Hidden</MenuItem><MenuItem value="view">View-only</MenuItem>
            {(policy.defaults[item.key] === 'edit' || policy.permissions[item.key] === 'edit') && <MenuItem value="edit" disabled={policy.defaults[item.key] !== 'edit'}>Editable</MenuItem>}
          </TextField>
        </Box>)}</Stack>
      </Paper>;
    })}
    {salesPermissions && <Paper component="details" variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
      <Typography component="summary" fontWeight={600} sx={{ cursor: 'pointer' }}>Advanced sales role permissions</Typography>
      <Stack direction="row" flexWrap="wrap">{salesDefaults.map(value => <FormControlLabel key={value} label={value} control={<Checkbox disabled={busy} checked={salesPermissions.includes(value)} onChange={event => setSalesPermissions(event.target.checked ? [...salesPermissions, value] : salesPermissions.filter(item => item !== value))} />} />)}</Stack>
      <Button size="small" variant="contained" disabled={busy} onClick={() => save(() => request('/sales/roles/sales', { method: 'PUT', body: JSON.stringify({ permissions: salesPermissions }) }), 'Sales role permissions updated.')}>Save sales role permissions</Button>
    </Paper>}
    <Paper variant="outlined" sx={{ p: { xs: 2, sm: 2.5 }, borderRadius: 2 }}>
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center', justifyContent: 'space-between' }}>
    <Typography variant="subtitle1" component="h3" fontWeight={700}>Audit trail</Typography>
    <Button variant="outlined" size="small" aria-expanded={auditOpen} aria-controls="sales-audit-history" onClick={() => {
      setAuditOpen(!auditOpen);
      if (!auditOpen && !audit && !auditLoading) loadAudit().catch(error => setError(error.message));
    }}>{auditOpen ? 'Hide audit trail' : 'Show audit trail'}</Button></Box>
    <Box id="sales-audit-history" hidden={!auditOpen} sx={{ mt: auditOpen ? 2 : 0 }}>
    {auditOpen && <>
    <form className="form-stack" onSubmit={event => { event.preventDefault(); loadAudit().catch(error => setError(error.message)); }}>
      <div className="field-grid">{[['actor', 'Changed by (user ID)', 'text'], ['from', 'From', 'date'], ['to', 'To', 'date'], ['action', 'Action', 'text']].map(([key, label, type]) => <label className="field-label" key={key}>{label}<input type={type} value={filters[key]} onChange={event => setFilters({ ...filters, [key]: event.target.value })} /></label>)}
      <label className="field-label">Affected employee<select value={filters.employee} onChange={event => setFilters({ ...filters, employee: event.target.value })}><option value="">All</option>{data?.employees.map(employee => <option key={employee._id} value={employee._id}>{employee.name}</option>)}</select></label></div>
      <button className="button button-outline button-sm" disabled={auditLoading}>Filter audit log</button>
    </form>
    {auditLoading ? <p role="status">Loading audit entries…</p> : !audit ? null : !audit.length ? <p>No matching audit entries.</p> : <div className="table-scroll"><table><thead><tr><th>When (IST)</th><th>Changed by</th><th>Target</th><th>Action</th><th>Change</th></tr></thead><tbody>
      {audit.map(item => <tr key={item._id}><td>{new Date(item.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</td><td>{item.actor?.name || item.actor?._id || 'Unknown'}</td><td>{item.entity} {data?.employees.find(employee => employee._id === item.entityId)?.name || (item.entity === 'department' && data?.departments.find(department => department.id === item.entityId)?.name) || item.entityId}</td><td>{item.action.replaceAll('_', ' ')}</td><td>{item.change && <>{data?.catalogue.find(feature => feature.key === item.change.feature)?.label || item.change.feature} · {item.change.before} → {item.change.after}</>}</td></tr>)}
    </tbody></table></div>}
    </>}
    </Box>
    </Paper>
    </Stack>
  </Box>;
}
