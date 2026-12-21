// Formatting shared by the therapist screens. (Their data comes from the /pro API endpoints.)
// Cents are shown only when there are any, so $15 − $1.50 doesn't read as $15 − $2 = $14.
export const money = (n) => {
  const v = Math.round(Number(n ?? 0) * 100) / 100;
  return `$${v.toLocaleString('en-US', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
};
