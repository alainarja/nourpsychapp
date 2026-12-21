import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { Card, EmptyState, Header, ProductCover, QueryView, Row, Screen, styles } from '../../components/ui';
import { PayBadge } from '../../components/PayBadge';
import { useAuth } from '../../context/AuthContext';
import { useApi } from '../../api/hooks';
import { colors } from '../../theme';
import { dateKey, shortDate } from '../../utils/date';

export default function Purchases() {
  useAuth();
  const q = useApi('/me/purchases?limit=50');
  const mine = q.data?.items ?? [];

  return (
    <Screen>
      <Header title="My Purchases" subtitle="Your guides, tools and recordings." back />
      <QueryView query={q}>
      {mine.length === 0 ? (
        <EmptyState icon="bag-handle-outline" title="No purchases yet" action="Browse Marketplace" onAction={() => router.push('/client/explore')} />
      ) : (
        <View style={{ gap: 12 }}>
          {mine.map((o) => {
            const p = o.product;
            return (
              <Card key={o.id} onPress={p ? () => router.push(`/client/product/${p.id}`) : undefined}>
                <Row gap={12}>
                  <View style={{ width: 64 }}><ProductCover product={p} height={72} /></View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.h3}>{p?.title ?? 'Removed product'}</Text>
                    <Text style={styles.muted}>Purchased {shortDate(dateKey(new Date(o.createdAt)))}</Text>
                  </View>
                  <Text style={{ fontWeight: '700', color: colors.primary }}>${o.price}</Text>
                </Row>
                {o.price > 0 && <PayBadge pay={o.pay} due="due · pay the seller by cash or transfer" style={{ marginTop: 8 }} />}
              </Card>
            );
          })}
        </View>
      )}
      </QueryView>
    </Screen>
  );
}
