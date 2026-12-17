// Confirm a booking or a marketplace purchase. Payments are offline (cash, bank transfer or card
// terminal, settled with the therapist or Shift & Thrive): nothing is charged here. The server decides
// employer coverage and creates the booking/order as "not paid" (or covered / free).
import { Ionicons } from '@expo/vector-icons';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { api, useApi, useInvalidate } from '../api/hooks';
import { Avatar, Button, Card, Divider, EmptyState, Header, Loading, ProductCover, Row, Screen, SectionTitle, styles } from '../components/ui';
import { onboardingRoute, useAuth } from '../context/AuthContext';
import { colors, radius } from '../theme';
import { notify } from '../utils/alert';
import { longDate, timeLabel } from '../utils/date';

const money = (n) => `$${(Math.round(n * 100) / 100).toFixed(n % 1 ? 2 : 0)}`;

function Line({ label, value, bold, tone }) {
  return (
    <Row style={{ justifyContent: 'space-between', marginVertical: 3 }}>
      <Text style={[bold ? styles.h3 : styles.body, tone && { color: tone }]}>{label}</Text>
      <Text style={[bold ? styles.h3 : styles.body, tone && { color: tone }]}>{value}</Text>
    </Row>
  );
}

export default function Checkout() {
  const params = useLocalSearchParams();
  const { user, account, refreshUser } = useAuth();
  const invalidate = useInvalidate();
  const isSession = params.type === 'session';
  const proQ = useApi(isSession && params.proId ? `/pros/${encodeURIComponent(params.proId)}` : null);
  const productQ = useApi(!isSession && params.productId ? `/products/${encodeURIComponent(params.productId)}` : null);
  const [stage, setStage] = useState('review'); // review | sending | done
  const [result, setResult] = useState(null);

  const gate = onboardingRoute(user);
  if (gate) return <Redirect href={gate} />;

  const q = isSession ? proQ : productQ;
  if (q.isLoading) return <Screen><Header title="Checkout" back /><Loading /></Screen>;

  const pro = proQ.data?.pro;
  const product = productQ.data?.product;
  const item = isSession ? pro : product;
  if (!item || (isSession && (!params.date || !params.time))) {
    return (
      <Screen>
        <Header title="Checkout" back />
        <EmptyState title="Nothing to check out" message={q.error?.message ?? 'This item is no longer available.'} />
      </Screen>
    );
  }

  // Preview only; the server checks again when booking.
  const plan = account.employerPlan;
  const remaining = plan ? plan.sessionsPerMember - plan.sessionsUsed : 0;
  const coverage = isSession && pro.coveredByEmployer && remaining > 0 ? { name: plan.orgName, remaining } : null;
  const subtotal = isSession ? pro.price ?? 60 : product.price;
  const total = coverage ? 0 : subtotal;

  const confirmOrder = async () => {
    setStage('sending');
    try {
      if (isSession) {
        const appt = await api('POST', '/appointments', { proId: pro.id, date: params.date, time: params.time, mode: params.mode ?? 'online' });
        setResult({ kind: 'session', id: appt.id, due: appt.pay.outstanding });
        invalidate('/me/appointments', `/pros/${pro.id}`);
        if (coverage) refreshUser().catch(() => {});
      } else {
        const { order, pay } = await api('POST', `/products/${encodeURIComponent(product.id)}/purchase`);
        setResult({ kind: 'order', id: order.id, due: pay.outstanding });
        invalidate('/me/purchases', '/products', '/me/receipts');
      }
      setStage('done');
    } catch (e) {
      setStage('review');
      notify(isSession ? 'Couldn’t book' : 'Couldn’t complete', e.message);
      if (e.status === 409) invalidate(`/pros/${params.proId}`);
    }
  };

  if (stage === 'done') {
    return (
      <Screen>
        <View style={{ alignItems: 'center', marginTop: 48 }}>
          <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: colors.successSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="checkmark" size={46} color={colors.success} />
          </View>
          <Text style={[styles.h1, { marginTop: 18, textAlign: 'center' }]}>{isSession ? 'Session booked' : product.category === 'workshop' ? "You're registered" : 'Order placed'}</Text>
          <Text style={[styles.muted, { textAlign: 'center', marginTop: 6 }]}>
            {isSession
              ? `${pro.name}\n${longDate(params.date)} at ${timeLabel(params.time)} · ${params.mode === 'in-person' ? 'In-person' : 'Online'}`
              : `${product.title} is now in My Purchases.`}
          </Text>
          <Text style={[styles.h3, { marginTop: 14, textAlign: 'center' }]}>
            {result.due > 0 ? `${money(result.due)} to pay` : coverage ? `Covered by ${coverage.name}` : 'Nothing to pay'}
          </Text>
          {result.due > 0 && <Text style={[styles.muted, { textAlign: 'center', marginTop: 4 }]}>{isSession ? 'Pay at your session (cash or card) or by bank transfer.' : 'Pay the seller by cash or bank transfer.'}</Text>}
        </View>
        <Button title="View receipt" variant="outline" icon="receipt-outline" style={{ marginTop: 32 }} onPress={() => router.replace({ pathname: `/receipts/${result.id}`, params: { kind: result.kind } })} />
        <Button title="Done" style={{ marginTop: 10 }} onPress={() => router.replace(isSession ? '/client/therapy' : '/client/purchases')} />
      </Screen>
    );
  }

  return (
    <Screen
      footer={
        <View style={{ padding: 16, paddingBottom: 24, backgroundColor: colors.bg }}>
          <Button title={isSession ? 'Confirm booking' : total > 0 ? 'Confirm order' : 'Confirm'} icon="checkmark" loading={stage === 'sending'} onPress={confirmOrder} />
        </View>
      }
    >
      <Header title="Checkout" back />

      <Card>
        {isSession ? (
          <Row gap={12}>
            <Avatar name={pro.name} size={52} />
            <View style={{ flex: 1 }}>
              <Text style={styles.h3}>{pro.name}</Text>
              <Text style={styles.muted}>{pro.title}</Text>
              <Text style={[styles.body, { marginTop: 4 }]}>{longDate(params.date)} · {timeLabel(params.time)}</Text>
              <Text style={styles.muted}>{params.mode === 'in-person' ? 'In-person' : 'Online video'} · {pro.sessionLength ?? 45} min</Text>
            </View>
          </Row>
        ) : (
          <Row gap={12}>
            <View style={{ width: 70 }}><ProductCover product={product} height={80} /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.h3}>{product.title}</Text>
              {!!product.subtitle && <Text style={styles.muted}>{product.subtitle}</Text>}
              {product.seller && <Text style={[styles.muted, { marginTop: 4 }]}>by {product.seller.name}</Text>}
            </View>
          </Row>
        )}
      </Card>

      {coverage && (
        <Row style={{ marginTop: 12, backgroundColor: colors.successSoft, padding: 12, borderRadius: radius.md }}>
          <Ionicons name="business-outline" size={18} color={colors.success} />
          <Text style={[styles.body, { flex: 1, color: colors.success }]}>
            Covered by {coverage.name} — {coverage.remaining} session{coverage.remaining === 1 ? '' : 's'} left
          </Text>
        </Row>
      )}

      <SectionTitle>Price</SectionTitle>
      <Card>
        <Line label={isSession ? 'Session' : 'Item'} value={money(subtotal)} />
        {coverage && <Line label="Employer coverage" value={`−${money(subtotal)}`} tone={colors.success} />}
        <Divider />
        <Line label="To pay" value={money(total)} bold />
      </Card>

      {total > 0 && (
        <Row style={{ marginTop: 12, backgroundColor: colors.tanSoft, padding: 12, borderRadius: radius.md, alignItems: 'flex-start' }}>
          <Ionicons name="wallet-outline" size={18} color={colors.tan} style={{ marginTop: 1 }} />
          <Text style={[styles.body, { flex: 1 }]}>
            Nothing is charged in the app. {isSession ? 'Pay at your session (cash or card) or by bank transfer.' : 'Pay the seller by cash or bank transfer.'} Your receipt shows what’s left to pay.
          </Text>
        </Row>
      )}

      {isSession && (
        <Row style={{ marginTop: 16, alignItems: 'flex-start' }}>
          <Ionicons name="time-outline" size={16} color={colors.muted} style={{ marginTop: 2 }} />
          <Text style={[styles.muted, { flex: 1 }]}>
            Free cancellation up to {pro.cancellationHours ?? 24}h before your session.
          </Text>
        </Row>
      )}
    </Screen>
  );
}
