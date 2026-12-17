// The provider network is chosen with Shift & Thrive and managed in the admin portal: read-only here.
import { Ionicons } from '@expo/vector-icons';
import { Text, View } from 'react-native';
import { useApi } from '../../../api/hooks';
import { Avatar, Card, EmptyState, Header, QueryView, Rating, Row, Screen, SectionTitle, styles } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import { colors } from '../../../theme';

function ProRow({ pro }) {
  return (
    <Row gap={12} style={{ paddingVertical: 10 }}>
      <Avatar name={pro.name} size={44} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.body, { fontWeight: '600' }]}>{pro.name}</Text>
        <Text style={styles.muted} numberOfLines={1}>{pro.title}{pro.specialties?.length ? ` · ${pro.specialties.slice(0, 3).join(', ')}` : ''}</Text>
        <Rating value={pro.rating} count={pro.reviews} size={12} />
      </View>
    </Row>
  );
}

export default function Providers() {
  const { user: org } = useAuth();
  const q = useApi(org ? '/org/providers' : null);
  const pros = q.data?.items ?? [];

  if (!org) return null;

  return (
    <Screen>
      <Header title="Providers" subtitle="Professionals your members can book with sponsored sessions." />

      <SectionTitle>Your network{q.data ? ` (${pros.length})` : ''}</SectionTitle>
      <QueryView query={q}>
        {pros.length === 0 ? (
          <EmptyState icon="medkit-outline" title="No providers yet" message="Shift & Thrive will set up your provider network with you." />
        ) : (
          <Card style={{ paddingVertical: 4 }}>
            {pros.map((p, i) => (
              <View key={p.id} style={{ borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
                <ProRow pro={p} />
              </View>
            ))}
          </Card>
        )}
      </QueryView>

      <Card style={{ marginTop: 14, backgroundColor: colors.tanSoft, borderColor: colors.tanSoft }}>
        <Row style={{ alignItems: 'flex-start' }}>
          <Ionicons name="information-circle-outline" size={18} color={colors.tan} />
          <Text style={[styles.body, { flex: 1 }]}>Contact Shift & Thrive to add or remove providers from your network.</Text>
        </Row>
      </Card>
    </Screen>
  );
}
