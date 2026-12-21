import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { formatMoney, PAY_LABEL, payTone, receiptNumber } from '../../components/receipts';
import { Badge, Button, Card, Divider, EmptyState, Header, Input, Loading, Logo, Row, Screen, styles } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { api, useAction, useApi } from '../../api/hooks';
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

const REQUEST_STATUS = {
  open: ['Refund requested', 'tan', 'The Shift & Thrive team will get back to you.'],
  approved: ['Refund approved', 'success', null],
  declined: ['Refund declined', 'danger', null],
};

// Client side of a refund: payments are offline, so the client asks and the team decides.
function RefundSection({ receipt }) {
  const [reason, setReason] = useState(null); // string while the form is open
  const requestsQ = useApi('/me/refund-requests?limit=50');
  const send = useAction((body) => api('POST', '/refund-requests', body), { invalidate: ['/me/refund-requests'] });
  const refundable = receipt.pay.received - receipt.pay.refunded;
  const latest = (requestsQ.data?.items ?? []).filter((x) => x.targetId === receipt.id).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
  if (requestsQ.isLoading) return null;

  const status = latest && REQUEST_STATUS[latest.status];
  return (
    <Card style={{ marginTop: 16 }}>
      <Text style={styles.h3}>Refund</Text>
      {status && (
        <View style={{ marginTop: 8 }}>
          <Badge label={status[0]} tone={status[1]} />
          <Text style={[styles.muted, { marginTop: 6 }]}>Your reason: {latest.reason}</Text>
          {(latest.decisionNote || status[2]) && <Text style={[styles.body, { marginTop: 4 }]}>{latest.decisionNote || status[2]}</Text>}
        </View>
      )}
      {latest?.status !== 'open' && refundable > 0 && (reason === null ? (
        <Button small variant="outline" icon="return-down-back-outline" title="Request a refund" style={{ marginTop: 12 }} onPress={() => setReason('')} />
      ) : (
        <View style={{ marginTop: 12 }}>
          <Input multiline label="Why are you asking for a refund?" value={reason} onChangeText={setReason} />
          {!!send.error && <Text style={{ color: colors.danger, marginTop: -4 }}>{send.error}</Text>}
          <Row style={{ marginTop: 10 }}>
            <Button small variant="outline" title="Cancel" style={{ flex: 1 }} onPress={() => { setReason(null); send.reset(); }} />
            <Button
              small
              title="Send request"
              style={{ flex: 1 }}
              loading={send.busy}
              disabled={!reason.trim()}
              onPress={async () => { if (await send.run({ kind: receipt.kind, targetId: receipt.id, reason: reason.trim() })) setReason(null); }}
            />
          </Row>
        </View>
      ))}
      {!status && refundable <= 0 && <Text style={[styles.muted, { marginTop: 6 }]}>Refunds are possible once a payment has been received.</Text>}
    </Card>
  );
}

export default function Receipt() {
  const { id } = useLocalSearchParams();
  const { user } = useAuth();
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
  const fullyRefunded = pay.received > 0 && pay.refunded >= pay.received;

  return (
    <Screen>
      <Header title="Receipt" back />
      <Card>
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <Logo size={22} tagline={false} />
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={[styles.muted, { fontSize: 12 }]}>Receipt no.</Text>
            <Text style={[styles.body, { fontWeight: '700' }]}>{receiptNumber(r.id)}</Text>
            <View style={{ marginTop: 6 }}>{r.coveredBy ? <Badge label="Covered" tone="success" /> : fullyRefunded ? <Badge label="Refunded" tone="muted" /> : <Badge label={PAY_LABEL[pay.status]} tone={payTone(pay.status)} />}</View>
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
          {covered ? 'No payment required' : fullyRefunded ? 'Your payment was refunded in full.' : pay.outstanding > 0 ? 'Payments are made offline — cash, card at the session or bank transfer.' : 'Payment received — thank you.'}
        </Text>
      </Card>

      {user?.role === 'client' && !r.coveredBy && <RefundSection receipt={r} />}

      <Text style={[styles.muted, { marginTop: 12, textAlign: 'center' }]}>This receipt is not a tax invoice.</Text>
      <Row style={{ marginTop: 16 }}>
        <Button variant="outline" icon="download-outline" title="Download PDF" style={{ flex: 1 }} onPress={() => comingSoon('PDF receipts')} />
        <Button variant="outline" icon="mail-outline" title="Email receipt" style={{ flex: 1 }} onPress={() => comingSoon('Emailed receipts')} />
      </Row>
    </Screen>
  );
}
