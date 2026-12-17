import { Ionicons } from '@expo/vector-icons';
import { Text, View } from 'react-native';
import { useApi } from '../../api/hooks';
import { money } from '../../components/pro/money';
import { Card, Header, QueryView, Rating, Row, Screen, SectionTitle, StatCard, styles } from '../../components/ui';
import { colors, radius } from '../../theme';
import { MONTHS } from '../../utils/date';

const TIPS = [
  'Complete every section of your profile — clients filter by specialty and language.',
  'Keep at least 10 open slots per week so you show up in "available soon" results.',
  'Publish a free resource in the Marketplace to introduce your approach.',
  'Host a live workshop; attendees often book a first session afterwards.',
];

export default function Growth() {
  const q = useApi('/pro/growth');
  const g = q.data;
  const months = (g?.months ?? []).map((m) => ({ label: MONTHS[Number(m.month.slice(5, 7)) - 1].slice(0, 3), count: m.sessions }));
  const data = g && {
    months,
    max: Math.max(1, ...months.map((m) => m.count)),
    newClients: g.newClientsThisMonth,
    sales: g.sales,
    revenue: g.salesRevenue,
    cancelRate: g.cancellationRate,
  };

  return (
    <Screen>
      <Header title="Practice Growth" subtitle="Analytics and visibility." back />
      <QueryView query={q}>
      {data && (
      <>
      <Row gap={10}>
        <StatCard value={data.newClients} label="New clients this month" />
        <StatCard value={`${data.cancelRate}%`} label="Cancellation rate" />
      </Row>
      <Row gap={10} style={{ marginTop: 10 }}>
        <StatCard value={data.sales} label="Product sales" />
        <StatCard value={money(data.revenue)} label="Product revenue" />
      </Row>

      <SectionTitle>Sessions per month</SectionTitle>
      <Card>
        {data.months.map((m) => (
          <Row key={m.label} gap={10} style={{ marginVertical: 5 }}>
            <Text style={[styles.muted, { width: 32 }]}>{m.label}</Text>
            <View style={{ flex: 1, height: 14, backgroundColor: colors.tanSoft, borderRadius: radius.pill, overflow: 'hidden' }}>
              <View style={{ width: `${(m.count / data.max) * 100}%`, height: '100%', backgroundColor: colors.primary, borderRadius: radius.pill }} />
            </View>
            <Text style={{ width: 24, textAlign: 'right', fontWeight: '700', color: colors.primary }}>{m.count}</Text>
          </Row>
        ))}
      </Card>

      <SectionTitle>Reputation</SectionTitle>
      <Card>
        <Rating value={g.rating} count={g.reviews} size={16} />
        <Text style={[styles.muted, { marginTop: 6 }]}>Clients can review a session once you mark it completed.</Text>
      </Card>
      </>
      )}
      </QueryView>

      <SectionTitle>Boost your visibility</SectionTitle>
      <Card>
        {TIPS.map((t) => (
          <Row key={t} style={{ alignItems: 'flex-start', marginBottom: 10 }}>
            <Ionicons name="leaf-outline" size={16} color={colors.tan} style={{ marginTop: 3 }} />
            <Text style={[styles.body, { flex: 1, fontSize: 14 }]}>{t}</Text>
          </Row>
        ))}
      </Card>
    </Screen>
  );
}
