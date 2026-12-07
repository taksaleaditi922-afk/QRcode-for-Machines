export async function loadTrackedTicket(call, tokens, ticketNumber) {
  const sessions = [...new Set(tokens.filter(Boolean))];
  if (!sessions.length) throw new Error('Verify your registered phone on the customer page to track this request.');
  for (const token of sessions) {
    try {
      const data = await call('/tickets/mine', { headers: { Authorization: 'Bearer ' + token } });
      const ticket = data.items.find(item => item.ticketNumber === ticketNumber);
      if (ticket) return ticket;
    } catch (error) {
      if (![401, 403].includes(error.status)) throw error;
    }
  }
  throw new Error('This request is not available in your current customer session. Verify the registered phone linked to this product.');
}
