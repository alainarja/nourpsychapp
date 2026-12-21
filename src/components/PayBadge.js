// Payment status of a session or purchase. Payments are made offline (cash, bank transfer…).
import { Text, View } from 'react-native';
import { colors } from '../theme';
import { Badge } from './ui';

const STATUS = {
  paid: { label: 'Paid', tone: 'success' },
  partially_paid: { label: 'Partially paid', tone: 'tan' },
  unpaid: { label: 'Not paid yet', tone: 'muted' },
};

// `due` words the amount still owed: the client's view of a session by default.
export function PayBadge({ pay, covered, style, due = 'due · pay at your session or by transfer' }) {
  if (!pay) return null;
  if (covered) return <View style={style}><Badge label="Covered by your employer" tone="success" /></View>;
  const s = STATUS[pay.status] ?? STATUS.unpaid;
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 6 }, style]}>
      <Badge label={s.label} tone={s.tone} />
      {pay.outstanding > 0 && <Text style={{ color: colors.muted, fontSize: 12 }}>${pay.outstanding} {due}</Text>}
    </View>
  );
}
