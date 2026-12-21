import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ClinicalProfileCard, MedicationsPanel, PrescriptionsPanel } from '../../../components/pro/MedicationPanels';
import { api, useApi, useInvalidate } from '../../../api/hooks';
import { useAuth } from '../../../context/AuthContext';
import { Avatar, Badge, Button, Card, ChipGroup, EmptyState, Header, Input, Loading, Row, Screen, Segmented, StatCard, styles } from '../../../components/ui';
import { ASSESSMENTS } from '../../../data/assessments';
import { NOTE_TEMPLATES } from '../../../data/noteTemplates';
import { apptDateTime } from '../../../utils/sessions';
import { colors } from '../../../theme';
import { confirm, notify } from '../../../utils/alert';
import { longDate, shortDate, timeLabel } from '../../../utils/date';
import { PAY_LABEL, formatMoney, payTone } from '../../../components/receipts';
import { RecordPayment } from '../../../components/pro/RecordPayment';

const STATUS_TONE = { booked: 'primary', completed: 'success', cancelled: 'muted' };

export default function ClientRecord() {
  const { id } = useLocalSearchParams();
  const { user } = useAuth();
  const me = user?.id;
  const invalidate = useInvalidate();
  const path = `/pro/clients/${encodeURIComponent(id)}`;
  const q = useApi(path);
  const refresh = () => invalidate(path);
  const [tab, setTab] = useState('sessions');
  const [draft, setDraft] = useState('');
  const [template, setTemplate] = useState(null);

  const rec = q.data;
  const client = rec?.client;
  // Newest first from the API.
  const appts = useMemo(() => rec?.sessions ?? [], [rec]);
  const myNotes = rec?.notes ?? [];
  const results = rec?.assessments ?? [];

  if (!client) return <Screen><Header title="Client" back />{q.isLoading ? <Loading /> : <EmptyState title="Client not found" message={q.error?.message} />}</Screen>;

  const act = async (fn, after = []) => {
    try {
      await fn();
    } catch (e) {
      notify('Couldn’t update', e.message);
    }
    invalidate(path, '/pro/dashboard', '/pro/calendar', '/pro/clients', '/pro/earnings', ...after);
  };

  const isPsychiatrist = user?.proType === 'psychiatrist';
  const now = new Date();
  const completed = appts.filter((a) => a.status === 'completed').length;
  const next = [...appts].reverse().find((a) => a.status === 'booked' && apptDateTime(a) > now);

  const pickTemplate = (t) => {
    setTemplate(t);
    const tpl = NOTE_TEMPLATES.find((x) => x.id === t);
    if (tpl && !draft.trim()) setDraft(tpl.skeleton);
  };

  const saveNote = async () => {
    if (!draft.trim()) return;
    try {
      await api('POST', `${path}/notes`, { text: draft.trim(), template });
      setDraft('');
      setTemplate(null);
      refresh();
    } catch (e) {
      notify('Couldn’t save the note', e.message);
    }
  };

  return (
    <Screen>
      <Header
        title="Client record"
        back
        right={<Button small variant="secondary" icon="chatbubble-ellipses-outline" title="Message" onPress={() => router.push(`/messages/${id}`)} />}
      />
      <Row gap={14} style={{ marginBottom: 14 }}>
        <Avatar name={client.name} size={64} />
        <View style={{ flex: 1 }}>
          <Text style={styles.h2}>{client.name}</Text>
          {!!client.email && <Text style={styles.muted}>{client.email}</Text>}
          {!!client.concern && <Text style={styles.muted}>{[client.concern, client.approach].filter(Boolean).join(' · ')}</Text>}
        </View>
      </Row>
      <Row gap={10} style={{ marginBottom: 12 }}>
        <StatCard value={completed} label="Sessions completed" />
        <StatCard value={next ? shortDate(next.date) : '—'} label={next ? `Next · ${timeLabel(next.time)}` : 'No upcoming'} />
      </Row>
      <Row style={{ marginBottom: 12 }}>
        <Ionicons name="lock-closed" size={14} color={colors.tan} />
        <Badge label="Confidential — visible only to you" tone="tan" />
      </Row>

      <ClinicalProfileCard clientId={id} profile={rec.clinicalProfile} onChange={refresh} />

      {isPsychiatrist ? (
        <View style={{ marginBottom: 14 }}>
          {/* Wraps instead of scrolling so Prescriptions is never hidden off-screen. */}
          <ChipGroup
            value={tab}
            onChange={setTab}
            options={[
              { value: 'sessions', label: 'Sessions' }, { value: 'notes', label: `Notes (${myNotes.length})` }, { value: 'assess', label: 'Assessments' },
              { value: 'meds', label: 'Medications' }, { value: 'rx', label: 'Prescriptions' },
            ]}
          />
        </View>
      ) : (
        <Segmented
          value={tab}
          onChange={setTab}
          style={{ marginBottom: 14 }}
          options={[{ value: 'sessions', label: 'Sessions' }, { value: 'notes', label: `Notes (${myNotes.length})` }, { value: 'assess', label: 'Assessments' }]}
        />
      )}

      {tab === 'meds' && isPsychiatrist && <MedicationsPanel proId={me} clientId={id} meds={rec.medications} onChange={refresh} />}
      {tab === 'rx' && isPsychiatrist && <PrescriptionsPanel proId={me} clientId={id} clientName={client.name} prescriptions={rec.prescriptions} meds={rec.medications} onChange={refresh} />}

      {tab === 'sessions' && (appts.length === 0 ? <EmptyState title="No sessions" /> : appts.map((a) => {
        const isPast = apptDateTime(a) <= now;
        return (
          <Card key={a.id} style={{ marginBottom: 10 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.body, { fontWeight: '700' }]}>{longDate(a.date)} · {timeLabel(a.time)}</Text>
                <Text style={styles.muted}>{a.type} · {a.mode === 'online' ? 'Online' : 'In-person'} · ${a.price}</Text>
              </View>
              <Badge label={a.status} tone={STATUS_TONE[a.status]} />
            </Row>
            {a.status !== 'cancelled' && a.pay && (
              <Row style={{ marginTop: 8, gap: 8, alignItems: 'center' }}>
                <Badge label={a.pay.due === 0 ? 'Covered' : PAY_LABEL[a.pay.status]} tone={a.pay.due === 0 ? 'success' : payTone(a.pay.status)} />
                {a.pay.outstanding > 0 && <Text style={styles.muted}>{formatMoney(a.pay.outstanding)} still to receive</Text>}
              </Row>
            )}
            {a.status !== 'cancelled' && (
              <RecordPayment
                outstanding={a.pay?.outstanding}
                onSave={async (body) => {
                  try {
                    await api('POST', `/appointments/${a.id}/payments`, body);
                  } catch (e) {
                    notify('Couldn’t record the payment', e.message);
                    throw e;
                  } finally {
                    invalidate(path, '/pro/dashboard', '/pro/earnings');
                  }
                }}
              />
            )}
            {a.status === 'booked' && (
              <Row style={{ marginTop: 12 }}>
                {!isPast && a.mode === 'online' && <Button small title="Join" icon="videocam-outline" style={{ flex: 1 }} onPress={() => router.push(`/call/${a.id}`)} />}
                {isPast && <Button small title="Mark completed" icon="checkmark" style={{ flex: 1 }} onPress={() => act(() => api('POST', `/appointments/${a.id}/complete`))} />}
                <Button
                  small
                  variant="danger"
                  title="Cancel"
                  style={{ flex: 1 }}
                  onPress={() => confirm('Cancel session?', `${longDate(a.date)} at ${timeLabel(a.time)} with ${client.name}`, () => act(() => api('POST', `/appointments/${a.id}/cancel`, {})), 'Cancel session', true)}
                />
              </Row>
            )}
          </Card>
        );
      }))}

      {tab === 'notes' && (
        <>
          <Card style={{ marginBottom: 14 }}>
            <Text style={styles.label}>New session note</Text>
            <View style={{ marginBottom: 10 }}>
              <ChipGroup small options={NOTE_TEMPLATES.map((t) => ({ value: t.id, label: t.label }))} value={template} onChange={pickTemplate} />
            </View>
            <Input multiline placeholder="What happened in session, interventions, plan…" value={draft} onChangeText={setDraft} />
            <Button title="Save note" icon="save-outline" disabled={!draft.trim()} onPress={saveNote} />
          </Card>
          {myNotes.length === 0 ? <EmptyState icon="document-text-outline" title="No notes yet" /> : myNotes.map((n) => (
            <Card key={n.id} style={{ marginBottom: 10 }}>
              <Row style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                <Row gap={6}>
                  <Text style={styles.muted}>{new Date(n.createdAt).toLocaleDateString()}</Text>
                  {!!n.template && <Badge label={n.template.toUpperCase()} />}
                </Row>
                <Pressable hitSlop={8} onPress={() => confirm('Delete note?', 'This cannot be undone.', () => act(() => api('DELETE', `/pro/notes/${n.id}`)), 'Delete', true)}>
                  <Ionicons name="trash-outline" size={18} color={colors.danger} />
                </Pressable>
              </Row>
              <Text style={styles.body}>{n.text}</Text>
            </Card>
          ))}
        </>
      )}

      {tab === 'assess' && (
        <>
          <Row style={{ marginBottom: 14 }}>
            {Object.values(ASSESSMENTS).map((a) => (
              <Button key={a.id} small variant="secondary" title={`Administer ${a.name}`} style={{ flex: 1 }} onPress={() => router.push(`/assessment/${a.id}?clientId=${id}`)} />
            ))}
          </Row>
          {results.length === 0 ? <EmptyState icon="clipboard-outline" title="No assessments yet" message="Administer a PHQ-9 or GAD-7 in session to track progress." /> : results.map((r) => (
            <Card key={r.id} style={{ marginBottom: 10 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <View>
                  <Text style={[styles.body, { fontWeight: '700' }]}>{ASSESSMENTS[r.type]?.name ?? r.type} · {r.score}</Text>
                  <Text style={styles.muted}>{new Date(r.createdAt).toLocaleDateString()} · {r.administeredBy ? 'In session' : 'Self-reported'}</Text>
                </View>
                <Row gap={6}>
                  <Badge label={r.band} tone="primary" />
                  {r.risk && <Badge label="Risk" tone="danger" />}
                </Row>
              </Row>
            </Card>
          ))}
        </>
      )}
    </Screen>
  );
}
