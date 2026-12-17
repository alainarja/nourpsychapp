import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Text, View } from 'react-native';
import { useApi } from '../../../api/hooks';
import { BarRow } from '../../../components/admin/shared';
import { NotificationBell } from '../../../components/NotificationBell';
import { planById } from '../../../components/org/plans';
import { Badge, Card, MenuRow, QueryView, Row, Screen, SectionTitle, StatCard, styles } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import { colors, fonts, radius } from '../../../theme';

// Smallest group the server reports engagement for, so individuals can't be singled out.
const MIN_GROUP = 5;

// Totals only — the server never returns who booked what.
export default function OrgDashboard() {
  const { user: org } = useAuth();
  const q = useApi(org ? '/org/dashboard' : null);
  const d = q.data;

  if (!org) return null;
  const plan = planById(d?.plan ?? org.plan);
  const seats = d?.seats ?? org.seats ?? 0;
  const inUse = d ? d.members.active + d.members.invited : 0;
  const seatPct = seats ? Math.round((inUse / seats) * 100) : 0;
  const departments = [...(d?.departments ?? [])].sort((a, b) => b.members - a.members);
  const maxDept = Math.max(1, ...departments.map((x) => x.members));

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between', marginTop: 8, marginBottom: 18 }}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.muted, { fontSize: 16 }]}>Organization</Text>
          <Text style={{ fontFamily: fonts.serif, fontSize: 28, fontWeight: '700', color: colors.primary }} numberOfLines={1}>{org.name}</Text>
          <View style={{ marginTop: 4 }}><Badge label={`${plan.name} plan`} tone="tan" /></View>
        </View>
        <NotificationBell />
      </Row>

      <Card style={{ backgroundColor: colors.primarySoft, borderColor: colors.primarySoft, marginBottom: 14 }}>
        <Row style={{ alignItems: 'flex-start' }}>
          <Ionicons name="lock-closed-outline" size={18} color={colors.primary} />
          <Text style={[styles.body, { flex: 1, fontSize: 13 }]}>
            <Text style={{ fontWeight: '700' }}>Aggregated & anonymised.</Text> You never see who booked what or any clinical information.
          </Text>
        </Row>
      </Card>

      <QueryView query={q}>
        {d && (
          <>
            <Row gap={10}>
              <StatCard value={`${inUse}/${seats}`} label="Seats used" />
              <StatCard value={d.members.invited} label="Pending invites" />
              <StatCard value={d.sessions.used} label="Sessions used" />
            </Row>

            <SectionTitle>Utilization</SectionTitle>
            <Card>
              <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                <Text style={styles.body}>Seats</Text>
                <Text style={[styles.muted, { fontWeight: '600' }]}>{seatPct}%</Text>
              </Row>
              <View style={{ height: 10, borderRadius: radius.pill, backgroundColor: colors.tanSoft, overflow: 'hidden', marginBottom: 14 }}>
                <View style={{ width: `${Math.min(100, seatPct)}%`, height: '100%', backgroundColor: colors.primary }} />
              </View>
              <BarRow label="Sessions used of annual allowance" value={d.sessions.used} max={Math.max(1, d.sessions.allowance)} suffix={` / ${d.sessions.allowance}`} color={colors.tan} />
              {d.engagedMembers != null ? (
                <BarRow label="Members who have used care" value={d.engagedMembers} max={Math.max(1, d.members.active)} suffix={` / ${d.members.active}`} color={colors.success} />
              ) : (
                <Text style={styles.muted}>Member engagement appears once {MIN_GROUP} or more members are active, to protect anonymity.</Text>
              )}
            </Card>

            <SectionTitle>Members by department</SectionTitle>
            <Card>
              {departments.length === 0 ? <Text style={styles.muted}>No active members yet.</Text> : departments.map((x) => (
                <BarRow key={x.name} label={x.name} value={x.members} max={maxDept} />
              ))}
              <Text style={styles.muted}>Headcount only — usage is never broken down by department or person.</Text>
            </Card>
          </>
        )}
      </QueryView>

      <Card style={{ marginTop: 16, paddingVertical: 4 }}>
        <MenuRow icon="person-add-outline" title="Invite members" subtitle="Give your team access to care" onPress={() => router.push('/org/members')} />
        <MenuRow icon="medkit-outline" title="Provider network" subtitle={`${d?.providers ?? (org.proIds ?? []).length} affiliated professionals`} onPress={() => router.push('/org/providers')} />
        <MenuRow icon="document-text-outline" title="Your plan" subtitle={`${plan.name} · ${seats} seats`} onPress={() => router.push('/org/plan')} />
      </Card>
    </Screen>
  );
}
