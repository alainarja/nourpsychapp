import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { formatMoney, PAY_LABEL, payTone } from '../../components/receipts';
import { Badge, Card, EmptyState, Header, QueryView, Row, Screen, styles } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useApi } from '../../api/hooks';
import { colors } from '../../theme';
import { shortDate, dateKey } from '../../utils/date';

export default function Receipts() {
  const { user } = useAuth();
  const q = useApi('/me/receipts');
  const rows = q.data?.items ?? [];
  const isPro = user.role === 'pro';
  // Money actually received (payments are recorded offline).
  const total = rows.reduce((s, r) => s + (r.pay?.received ?? 0), 0);

  return (
    <Screen>
      <Header title={isPro ? 'Sales receipts' : 'Receipts'} subtitle={isPro ? 'Completed sessions and marketplace sales.' : 'Payments for sessions and purchases.'} back />

      {rows.length > 0 && (
        <Card style={{ marginBottom: 14 }}>
          <Text style={styles.muted}>{isPro ? 'Total received' : 'Total paid'}</Text>
          <Text style={{ fontSize: 28, fontWeight: '700', color: colors.primary }}>{formatMoney(total)}</Text>
          <Text style={styles.muted}>{rows.length} receipt{rows.length === 1 ? '' : 's'}</Text>
        </Card>
      )}

      {q.isLoading || q.error ? <QueryView query={q} /> : rows.length === 0 ? (
        <EmptyState icon="receipt-outline" title="No receipts yet" message={isPro ? 'Receipts appear after completed sessions and sales.' : 'Receipts appear after you book a session or buy a product.'} />
      ) : (
        <View style={{ gap: 10 }}>
          {rows.map((r) => (
            <Card key={r.id} onPress={() => router.push(`/receipts/${r.id}`)} style={{ paddingVertical: 12 }}>
              <Row gap={12}>
                <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={r.kind === 'session' ? 'videocam-outline' : 'bag-handle-outline'} size={20} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.h3} numberOfLines={1}>{r.title}</Text>
                  <Text style={styles.muted}>{r.counterparty} · {shortDate(dateKey(new Date(r.date)))}</Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <Text style={styles.h3}>{formatMoney(r.coveredBy ? r.price : r.pay.due)}</Text>
                  {r.coveredBy ? <Badge label="Covered" tone="success" /> : <Badge label={PAY_LABEL[r.pay.status]} tone={payTone(r.pay.status)} />}
                </View>
              </Row>
            </Card>
          ))}
        </View>
      )}
    </Screen>
  );
}
