// Formatting shared by the therapist screens. (Their data comes from the /pro API endpoints.)
export const money = (n) => `$${Math.round(n).toLocaleString('en-US')}`;
