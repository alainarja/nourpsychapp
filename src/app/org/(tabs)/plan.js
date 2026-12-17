// The organization's plan. Plan, seats, sessions per member and billing are agreed with
// Shift & Thrive and set by the team in the admin portal, so this screen is read-only.
import { Ionicons } from '@expo/vector-icons';
import { Linking, Text } from 'react-native';
import { useApi } from '../../../api/hooks';
import { planById } from '../../../components/org/plans';
import { Badge, Button, Card, Header, Row, Screen, SectionTitle, styles } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import { colors } from '../../../theme';

const SUPPORT_EMAIL = 'support@shiftandthrive.com';

export default function Plan() {
  const { user: org } = useAuth();
  const { data: d } = useApi(org ? '/org/dashboard' : null);

  if (!org) return null;
  const plan = planById(d?.plan ?? org.plan);
  const seats = d?.seats ?? org.seats ?? 0;
  const perMember = d?.sessionsPerMember ?? org.sessionsPerMember ?? plan.sessionsPerMember;
  const inUse = d ? d.members.active + d.members.invited : null;

  return (
    <Screen>
      <Header title="Your plan" subtitle="Set up with the Shift & Thrive team." />

      <Card style={{ marginBottom: 14, backgroundColor: colors.primary, borderColor: colors.primary }}>
        <Text style={{ color: colors.white, opacity: 0.8 }}>Current plan</Text>
        <Text style={{ color: colors.white, fontSize: 26, fontWeight: '700', marginVertical: 4 }}>{plan.name}</Text>
        <Text style={{ color: colors.white }}>
          {seats} seats · {perMember} sessions / member / year
        </Text>
      </Card>

      <SectionTitle>Details</SectionTitle>
      <Card>
        <Row style={{ justifyContent: 'space-between', paddingVertical: 6 }}>
          <Text style={styles.body}>Seats</Text>
          <Text style={[styles.body, { fontWeight: '600' }]}>{inUse != null ? `${inUse} of ${seats} in use` : seats}</Text>
        </Row>
        <Row style={{ justifyContent: 'space-between', paddingVertical: 6 }}>
          <Text style={styles.body}>Sessions per member</Text>
          <Text style={[styles.body, { fontWeight: '600' }]}>{perMember} / year</Text>
        </Row>
        {d && (
          <Row style={{ justifyContent: 'space-between', paddingVertical: 6 }}>
            <Text style={styles.body}>Provider network</Text>
            <Text style={[styles.body, { fontWeight: '600' }]}>{d.providers} professionals</Text>
          </Row>
        )}
        <Text style={[styles.muted, { marginTop: 8, marginBottom: 4 }]}>Included</Text>
        {plan.features.map((f) => (
          <Row key={f} gap={6} style={{ marginTop: 3 }}>
            <Ionicons name="checkmark-circle" size={14} color={colors.success} />
            <Text style={[styles.body, { fontSize: 13, flex: 1 }]}>{f}</Text>
          </Row>
        ))}
      </Card>

      <SectionTitle>Billing</SectionTitle>
      <Card>
        <Row style={{ alignItems: 'flex-start' }}>
          <Ionicons name="document-text-outline" size={18} color={colors.primary} />
          <Text style={[styles.body, { flex: 1 }]}>Invoices are sent to {org.contactName ?? org.name} ({org.email}) and paid by bank transfer.</Text>
        </Row>
        <Badge label="No card payments in the app" tone="muted" />
      </Card>

      <Card style={{ marginTop: 14, backgroundColor: colors.tanSoft, borderColor: colors.tanSoft }}>
        <Row style={{ alignItems: 'flex-start' }}>
          <Ionicons name="information-circle-outline" size={18} color={colors.tan} />
          <Text style={[styles.body, { flex: 1 }]}>
            Contact Shift & Thrive to change your plan, add seats or adjust sessions per member.
          </Text>
        </Row>
        <Button small variant="outline" icon="mail-outline" title={SUPPORT_EMAIL} style={{ marginTop: 10 }} onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Plan change — ${org.name}`)}`)} />
      </Card>
    </Screen>
  );
}
