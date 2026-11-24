export function ticketProductText(ticket, field) {
  const products = ticket.affectedProducts?.length ? ticket.affectedProducts : [{ productName: ticket.machine?.productType || ticket.machineType, productNumber: ticket.machine?.serialNumber, model: ticket.machine?.model }];
  return products.map(product => product[field] || 'Not recorded').join(', ');
}
