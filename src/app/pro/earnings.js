// A therapist's earnings, computed by the server from payments actually received (payments are
// offline: cash, card at the session or bank transfer, recorded by the therapist or Shift & Thrive).
import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { useApi } from '../../api/hooks';
import { money } from '../../components/pro/money';
import { formatMoney } from '../../components/receipts';
import { Button, Card, Divider, EmptyState, Header, QueryView, Row, Screen, SectionTitle, styles } from '../../components/ui';
import { colors } from '../../theme';
import { dateKey, shortDate } from '../../utils/date';

const pct = (rate) => (rate == null ? 'not set' : `${Math.round(rate * 1000) / 10}%`);

function Line({ label, value, bold, tone }) {
  return (
    <Row style={{ justifyContent: 'space-between', marginVertical: 3 }}>
      <Text style={[bold ? styles.h3 : styles.body, tone && { color: tone }, { flex: 1 }]}>{label}</Text>
      <Text style={[bold ? styles.h3 : styles.body, tone && { color: tone }]}>{value}</Text>
    </Row>
  );
}

function Part({ title, part }) {
  return (
    <Card style={{ marginBottom: 10 }}>
      <Text style={[styles.label, { marginBottom: 4 }]}>{title} · {part.count}</Text>
      <Line label="Collected" value={money(part.collected)} />
      <Line label={`Platform commission (${pct(part.rate)})`} value={`−${money(part.commission)}`} />
      <Divider />
      <Line label="Your share" value={money(part.net)} bold />
    </Card>
  );
}

export default function Earnings() {
  const q = useApi('/pro/earnings');
  const receiptsQ = useApi('/me/receipts');
  const e = q.data?.earnings;
  const recent = (receiptsQ.data?.items ?? []).filter((r) => r.pay.received > 0).slice(0, 30);

  return (
    <Screen>
      <Header title="Earnings" subtitle="Based on payments received." back />
      <QueryView query={q}>
        {e && (
          <>
            <Card style={{ alignItems: 'center', paddingVertical: 20, marginBottom: 12 }}>
              <Text style={styles.muted}>Total earned</Text>
              <Text style={{ fontSize: 34, fontWeight: '700', color: colors.primary, marginVertical: 4 }}>{money(e.earned)}</Text>
              <Text style={styles.muted}>Your share after the platform commission</Text>
            </Card>
            <Part title="Sessions" part={e.sessions} />
            <Part title="Marketplace" part={e.marketplace} />
            <Card style={{ marginBottom: 10 }}>
              <Line label="Collected by you directly" value={`−${money(e.heldByTherapist)}`} />
              <Line label="Paid out to you" value={`−${money(e.paidOut)}`} />
              {e.processing > 0 && <Line label="Payout on its way" value={`−${money(e.processing)}`} />}
              <Divider />
              <Line label={e.balance < 0 ? 'You owe Shift & Thrive' : 'Balance owed to you'} value={money(Math.abs(e.balance))} bold tone={e.balance < 0 ? colors.danger : colors.primary} />
            </Card>
            <Text style={styles.muted}>Payments are made offline and recorded by you or the Shift & Thrive team. Unpaid sessions don’t count until payment is recorded.</Text>
            <Button title="Payouts & bank details" icon="cash-outline" variant="outline" style={{ marginTop: 14 }} onPress={() => router.push('/pro/payouts')} />
          </>
        )}
      </QueryView>

      <SectionTitle action="All receipts" onAction={() => router.push('/receipts')}>Recent payments</SectionTitle>
      {receiptsQ.isLoading ? null : recent.length === 0 ? <EmptyState icon="wallet-outline" title="No payments yet" /> : (
        <Card style={{ paddingVertical: 4 }}>
          {recent.map((r, i) => (
            <Row key={r.id} style={{ paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border, justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.body, { fontWeight: '600' }]} numberOfLines={1}>{r.kind === 'session' ? `Session · ${r.counterparty}` : r.title}</Text>
                <Text style={styles.muted}>{r.kind === 'session' ? 'Session' : 'Product'} · {shortDate(dateKey(new Date(r.date)))}</Text>
              </View>
              <Text style={{ fontWeight: '700', color: colors.success }}>+{formatMoney(r.pay.received)}</Text>
            </Row>
          ))}
        </Card>
      )}
    </Screen>
  );
}
