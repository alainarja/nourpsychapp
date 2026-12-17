// Receipt formatting helpers. Rows come from GET /me/receipts (clients: what they bought;
// therapists: completed sessions and sales).
export const formatMoney = (n) => `$${Number(n ?? 0).toFixed(Number(n) % 1 ? 2 : 0)}`;
export const receiptNumber = (id) => `ST-${id.replace(/[^a-z0-9]/gi, '').slice(-8).toUpperCase()}`;

export const PAY_LABEL = { paid: 'Paid', partially_paid: 'Partially paid', unpaid: 'Not paid' };
export const payTone = (status) => (status === 'paid' ? 'success' : status === 'partially_paid' ? 'tan' : 'muted');
