import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { Switch, Text, View } from 'react-native';
import { Badge, Button, Card, ChipGroup, EmptyState, Header, QueryView, Row, Screen, SectionTitle, styles } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { api, useApi, useInvalidate } from '../../api/hooks';
import { colors, radius } from '../../theme';
import { addDays, dateKey, parseKey, shortDate, timeLabel, todayKey, WEEKDAYS } from '../../utils/date';

const REMINDER_TIMES = ['08:00', '12:00', '18:00', '21:00'].map((t) => ({ value: t, label: timeLabel(t) }));

export default function Medications() {
  useAuth();
  const invalidate = useInvalidate();
  const q = useApi('/me/medications');
  const mine = useMemo(
    () => [...(q.data?.items ?? [])].sort((a, b) => (a.status === 'active' ? -1 : 1) - (b.status === 'active' ? -1 : 1)),
    [q.data],
  );
  const last7 = useMemo(() => Array.from({ length: 7 }, (_, i) => dateKey(addDays(new Date(), i - 6))), []);
  const prescribers = [...new Map(mine.filter((m) => m.prescriber).map((m) => [m.prescriber.id, m.prescriber])).values()];

  const takenOn = (med, day) => med.takenDates?.includes(day);
  const reminderFor = (medId) => mine.find((m) => m.id === medId)?.reminder ?? null;

  const toggleTaken = async (med) => {
    await api(med.takenToday ? 'DELETE' : 'PUT', `/me/medications/${med.id}/taken/${todayKey()}`).catch(() => {});
    invalidate('/me/medications');
  };

  const setReminder = async (med, patch) => {
    const r = reminderFor(med.id) ?? { enabled: false, times: ['08:00'] };
    await api('PUT', `/me/medications/${med.id}/reminder`, { enabled: patch.enabled ?? r.enabled, times: patch.times ?? r.times }).catch(() => {});
    invalidate('/me/medications');
  };

  return (
    <Screen>
      <Header title="My medications" subtitle="Track doses and set reminders." back />

      <Row style={{ backgroundColor: colors.primarySoft, padding: 12, borderRadius: radius.md, alignItems: 'flex-start' }}>
        <Ionicons name="information-circle-outline" size={18} color={colors.primary} style={{ marginTop: 1 }} />
        <Text style={[styles.muted, { flex: 1, color: colors.primary }]}>
          Only your psychiatrist can change your prescription. Never stop a medication suddenly without talking to them.
        </Text>
      </Row>

      {q.isLoading || q.error ? <QueryView query={q} /> : mine.length === 0 ? (
        <EmptyState icon="medical-outline" title="No medications" message="Medications prescribed by your psychiatrist will appear here." />
      ) : (
        mine.map((m) => {
          const prescriber = m.prescriber;
          const reminder = reminderFor(m.id);
          const active = m.status === 'active';
          const takenToday = !!m.takenToday;
          const adherence = last7.filter((d) => takenOn(m, d)).length;
          return (
            <Card key={m.id} style={{ marginTop: 14, opacity: active ? 1 : 0.7 }}>
              <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.h3}>{m.name} <Text style={[styles.muted, { fontSize: 15 }]}>{m.dose}</Text></Text>
                  <Text style={styles.muted}>{m.frequency}</Text>
                </View>
                <Badge label={active ? 'Active' : 'Stopped'} tone={active ? 'success' : 'muted'} />
              </Row>
              {!!m.instructions && <Text style={[styles.body, { marginTop: 8 }]}>{m.instructions}</Text>}
              <Text style={[styles.muted, { marginTop: 6 }]}>
                Prescribed by {prescriber?.name ?? 'your psychiatrist'}{m.startDate ? ` · since ${shortDate(m.startDate)}` : ''}
              </Text>

              {active && (
                <>
                  <SectionTitle>Last 7 days · {adherence}/7</SectionTitle>
                  <Row style={{ justifyContent: 'space-between' }}>
                    {last7.map((d) => {
                      const taken = takenOn(m, d);
                      return (
                        <View key={d} style={{ alignItems: 'center', gap: 4 }}>
                          <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: taken ? colors.success : colors.tanSoft }}>
                            {taken && <Ionicons name="checkmark" size={16} color={colors.white} />}
                          </View>
                          <Text style={[styles.muted, { fontSize: 11 }]}>{WEEKDAYS[parseKey(d).getDay()][0]}</Text>
                        </View>
                      );
                    })}
                  </Row>
                  <Button
                    small
                    style={{ marginTop: 14 }}
                    variant={takenToday ? 'secondary' : 'primary'}
                    icon={takenToday ? 'checkmark-done' : 'checkmark'}
                    title={takenToday ? 'Taken today · undo' : 'Mark taken today'}
                    onPress={() => toggleTaken(m)}
                  />

                  <Row style={{ justifyContent: 'space-between', marginTop: 16 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.body, { fontWeight: '600' }]}>Reminders</Text>
                      <Text style={styles.muted}>Push reminders arrive once notifications are connected.</Text>
                    </View>
                    <Switch value={!!reminder?.enabled} onValueChange={(enabled) => setReminder(m, { enabled })} trackColor={{ true: colors.primary, false: colors.border }} />
                  </Row>
                  {reminder?.enabled && (
                    <View style={{ marginTop: 10 }}>
                      <ChipGroup small multi options={REMINDER_TIMES} value={reminder.times ?? []} onChange={(times) => setReminder(m, { times })} />
                    </View>
                  )}
                </>
              )}
            </Card>
          );
        })
      )}

      {prescribers.length > 0 && (
        <Button
          title="Message my psychiatrist"
          icon="chatbubble-ellipses-outline"
          variant="outline"
          style={{ marginTop: 20 }}
          onPress={() => router.push(`/messages/${prescribers[0].id}`)}
        />
      )}
      <Text style={[styles.muted, { marginTop: 12, textAlign: 'center' }]}>
        Side effects that worry you? Contact your psychiatrist. In an emergency, <Text style={styles.link} onPress={() => router.push('/crisis')}>get help now</Text>.
      </Text>
    </Screen>
  );
}
