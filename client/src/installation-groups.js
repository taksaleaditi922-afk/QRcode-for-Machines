const normalize = value => String(value || '').trim().toLocaleLowerCase();

export function groupInstallationMachines(machines, contextKey = () => '') {
  const groups = new Map();
  for (const machine of machines) {
    const key = JSON.stringify([
      contextKey(machine),
      normalize(machine.productType || machine.model || 'Machine'),
      normalize(machine.model)
    ]);
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        productType: machine.productType || machine.model || 'Machine',
        model: machine.productType ? machine.model : '',
        machines: []
      };
      groups.set(key, group);
    }
    group.machines.push(machine);
  }
  return [...groups.values()];
}
