import { useLocalSearchParams } from 'expo-router';
import { Text, View } from 'react-native';
import { formatMoney, PAY_LABEL, payTone, receiptNumber } from '../../components/receipts';
import { Badge, Button, Card, Divider, EmptyState, Header, Loading, Logo, Row, Screen, styles } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useApi } from '../../api/hooks';
import { colors } from '../../theme';
import { comingSoon } from '../../utils/alert';
import { dateKey, longDate, timeLabel } from '../../utils/date';

function Field({ label, value }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={[styles.muted, { fontSize: 12 }]}>{label}</Text>
      <Text style={[styles.body, { fontWeight: '600' }]}>{value}</Text>
    </View>
  );
}

function Line({ label, value, bold, tone }) {
  return (
    <Row style={{ justifyContent: 'space-between', marginVertical: 3 }}>
      <Text style={[bold ? styles.h3 : styles.body, tone && { color: tone }, { flex: 1 }]}>{label}</Text>
      <Text style={[bold ? styles.h3 : styles.body, tone && { color: tone }]}>{value}</Text>
    </Row>
  );
}

export default function Receipt() {
  const { id } = useLocalSearchParams();
  useAuth();
  const q = useApi(`/me/receipts/${encodeURIComponent(id)}`);
  const r = q.data;

  if (!r) {
    return (
      <Screen>
        <Header title="Receipt" back />
        {q.isLoading ? <Loading /> : <EmptyState icon="receipt-outline" title="Receipt not found" message={q.error?.message} />}
      </Screen>
    );
  }

  const covered = r.coveredBy ? r.price : 0;
  const appt = r.session;
  const pay = r.pay;

  return (
    <Screen>
      <Header title="Receipt" back />
      <Card>
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <Logo size={22} tagline={false} />
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={[styles.muted, { fontSize: 12 }]}>Receipt no.</Text>
            <Text style={[styles.body, { fontWeight: '700' }]}>{receiptNumber(r.id)}</Text>
            <View style={{ marginTop: 6 }}>{r.coveredBy ? <Badge label="Covered" tone="success" /> : <Badge label={PAY_LABEL[pay.status]} tone={payTone(pay.status)} />}</View>
          </View>
        </Row>
        <Divider />
        <Row gap={12}>
          <Field label="Date" value={longDate(dateKey(new Date(r.date)))} />
          <Field label="Billed to" value={r.billedTo} />
        </Row>
        <Row gap={12} style={{ marginTop: 10 }}>
          <Field label="Provider" value={r.provider} />
          <Field label="Type" value={r.kind === 'session' ? 'Therapy session' : 'Marketplace'} />
        </Row>
        <Divider />
        <Line
          label={appt ? `${r.title}\n${longDate(appt.date)} · ${timeLabel(appt.time)} · ${appt.mode === 'online' ? 'Online' : 'In-person'}` : r.title}
          value={formatMoney(r.price)}
        />
        {covered > 0 && <Line label={`Covered by ${r.coveredBy}`} value={`−${formatMoney(covered)}`} tone={colors.success} />}
        <Divider />
        <Line label="Total" value={formatMoney(pay.due)} bold />
        {pay.received > 0 && <Line label="Received" value={formatMoney(pay.received)} tone={colors.success} />}
        {pay.refunded > 0 && <Line label="Refunded" value={`−${formatMoney(pay.refunded)}`} />}
        {pay.outstanding > 0 && <Line label="Left to pay" value={formatMoney(pay.outstanding)} bold tone={colors.tan} />}
        <Text style={[styles.muted, { marginTop: 10 }]}>
          {covered ? 'No payment required' : pay.outstanding > 0 ? 'Payments are made offline — cash, card at the session or bank transfer.' : 'Payment received — thank you.'}
        </Text>
      </Card>

      <Text style={[styles.muted, { marginTop: 12, textAlign: 'center' }]}>This receipt is not a tax invoice.</Text>
      <Row style={{ marginTop: 16 }}>
        <Button variant="outline" icon="download-outline" title="Download PDF" style={{ flex: 1 }} onPress={() => comingSoon('PDF receipts')} />
        <Button variant="outline" icon="mail-outline" title="Email receipt" style={{ flex: 1 }} onPress={() => comingSoon('Emailed receipts')} />
      </Row>
    </Screen>
  );
}
