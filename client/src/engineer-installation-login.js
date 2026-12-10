// A saved machine link can outlive the machine (for example after a data reset).
export async function openInstallationSession(call, token, machineCode) {
  const headers = { Authorization: 'Bearer ' + token };
  const lookup = await call('/machines/lookup/' + encodeURIComponent(machineCode), { headers });
  if (lookup.machine.status !== 'generated') throw new Error('Installation is already recorded for this machine.');
  await call('/engineer/installation/start', { method: 'POST', headers, body: JSON.stringify({ machineCode }) });
  return lookup;
}

export async function signInForInstallation(call, credentials, machineCode) {
  const session = await call('/auth/engineer/login', { method: 'POST', body: JSON.stringify(credentials) });
  try {
    const lookup = await call('/machines/lookup/' + encodeURIComponent(machineCode), { headers: { Authorization: 'Bearer ' + session.token } });
    return { session, lookup };
  } catch (error) {
    if (error.status === 404 || error.code === 'INSTALLATION_ASSIGNED_ELSEWHERE') return { session, lookup: null, ...(error.code ? { reason: error.code } : {}) };
    throw error;
  }
}
