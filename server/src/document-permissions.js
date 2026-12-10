export const documentPermissions = [
 ['Pre-installation checklist','documents.preinstallation'], ['Packing list','documents.packing'], ['Product diagram','documents.diagram'],
 ['Maintenance schedule','documents.maintenance'], ['Periodic maintenance tips','documents.periodic'], ['Preventive maintenance guidelines','documents.preventive'], ['Service/repair manual','documents.service'], ['Spare parts manual','documents.spares'], ['User manual','documents.user']
];
export const documentPermission = type => documentPermissions.find(([label])=>label===type)?.[1];
