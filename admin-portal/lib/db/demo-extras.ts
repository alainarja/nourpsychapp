// Demo records the app's seed data doesn't have yet (features that start in the portal).
// Loaded only with the demo data (memory mode / db:reset), never added to a real database.
export const DEMO_EXTRAS: Record<string, Record<string, unknown>[]> = {
  refundRequests: [
    {
      id: 'rr_1', kind: 'session', targetId: 'appt_pro_nour_client_omar_-2_12:00', userId: 'client_omar', status: 'open',
      reason: 'The video kept freezing and we lost about half of the session.', createdAt: '@iso:-1:18:20',
    },
    {
      id: 'rr_2', kind: 'order', targetId: 'ord_1', userId: 'client_sara', status: 'open',
      reason: 'I bought the worksheets twice by mistake (I already had them).', createdAt: '@iso:-2:09:10',
    },
  ],
  reports: [
    {
      id: 'rep_2', type: 'message', targetId: 'msg_2', reason: 'Not sure this is OK, it felt like pressure', status: 'open', reporterId: 'client_bella', createdAt: '@iso:-1:15:00',
    },
  ],
};
