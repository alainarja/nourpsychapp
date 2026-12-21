import { Ionicons } from '@expo/vector-icons';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, Text, View } from 'react-native';
import { api, useAction, useApi } from '../../api/hooks';
import { Avatar, Badge, Button, Card, EmptyState, Header, Input, Loading, Row, Screen, styles } from '../../components/ui';
import { onboardingRoute, useAuth } from '../../context/AuthContext';
import { colors } from '../../theme';
import { notify } from '../../utils/alert';
import { longDate, timeLabel } from '../../utils/date';

// Online sessions take place on an outside service (Google Meet, Zoom, Teams…). The therapist
// pastes the meeting link and passcode here; the client opens the link from the same screen.

const openLink = (url) => Linking.openURL(url).catch(() => notify('Couldn’t open the link', 'Copy it into your browser instead.'));

function MeetingDetails({ link, passcode }) {
  return (
    <View style={{ marginTop: 12, gap: 6 }}>
      <Text style={[styles.muted, { fontSize: 12 }]}>Meeting link</Text>
      <Text selectable style={[styles.body, { color: colors.primary }]}>{link}</Text>
      {!!passcode && (
        <>
          <Text style={[styles.muted, { fontSize: 12, marginTop: 6 }]}>Passcode</Text>
          <Text selectable style={[styles.h3, { letterSpacing: 1 }]}>{passcode}</Text>
        </>
      )}
    </View>
  );
}

// Therapist: add, change or remove the link.
function MeetingForm({ appt, onDone }) {
  const [link, setLink] = useState(appt.meetingLink ?? '');
  const [passcode, setPasscode] = useState(appt.meetingPasscode ?? '');
  const save = useAction((body) => api('PUT', `/appointments/${appt.id}/meeting`, body), {
    invalidate: [`/appointments/${appt.id}`, '/me/appointments', '/pro/calendar', '/pro/dashboard'],
  });
  const submit = async (body) => { if (await save.run(body)) onDone(); };
  return (
    <View style={{ marginTop: 12 }}>
      <Input
        label="Meeting link"
        icon="link-outline"
        placeholder="https://meet.google.com/abc-defg-hij"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        value={link}
        onChangeText={setLink}
      />
      <Input label="Passcode (if the meeting has one)" icon="key-outline" autoCapitalize="none" autoCorrect={false} value={passcode} onChangeText={setPasscode} />
      {!!save.error && <Text style={{ color: colors.danger, marginBottom: 8 }}>{save.fields.link ?? save.error}</Text>}
      <Row>
        {appt.meetingLink ? (
          <Button small variant="outline" title="Remove link" style={{ flex: 1 }} disabled={save.busy} onPress={() => submit({ link: '' })} />
        ) : null}
        <Button small title="Save and notify client" icon="send-outline" style={{ flex: 2 }} loading={save.busy} disabled={!link.trim()} onPress={() => submit({ link: link.trim(), passcode: passcode.trim() })} />
      </Row>
    </View>
  );
}

export default function OnlineSession() {
  const { apptId } = useLocalSearchParams();
  const { user } = useAuth();
  const q = useApi(`/appointments/${encodeURIComponent(apptId)}`);
  const [editing, setEditing] = useState(false);
  const appt = q.data;

  const gate = onboardingRoute(user);
  if (gate) return <Redirect href={gate} />;

  if (!appt) {
    return (
      <Screen>
        <Header title="Online session" back />
        {q.isLoading ? <Loading /> : <EmptyState icon="videocam-off-outline" title="Session not found" message="This session isn’t available to you." />}
      </Screen>
    );
  }

  const other = appt.with;
  const isPro = user.role === 'pro';
  const booked = appt.status === 'booked';
  const hasLink = !!appt.meetingLink;

  return (
    <Screen>
      <Header title="Online session" subtitle="Sessions take place on Google Meet, Zoom or a similar service." back />

      <Card>
        <Row gap={12}>
          <Avatar name={other?.name ?? '?'} size={44} />
          <View style={{ flex: 1 }}>
            <Text style={styles.h3}>{other?.name}</Text>
            <Text style={styles.muted}>{longDate(appt.date)} · {timeLabel(appt.time)}</Text>
          </View>
          <Badge label={booked ? (appt.type ?? 'Session') : appt.status} tone={booked ? 'primary' : 'muted'} />
        </Row>
      </Card>

      <Card style={{ marginTop: 12 }}>
        <Row gap={8}>
          <Ionicons name="videocam-outline" size={20} color={colors.primary} />
          <Text style={[styles.h3, { flex: 1 }]}>Meeting</Text>
          {isPro && booked && hasLink && !editing && <Button small variant="ghost" title="Change" onPress={() => setEditing(true)} />}
        </Row>

        {isPro && booked && (!hasLink || editing) ? (
          <>
            <Text style={[styles.muted, { marginTop: 8 }]}>
              Create the meeting in Google Meet, Zoom or another service, then paste the link here. Your client gets a notification and sees it on their session.
            </Text>
            <MeetingForm appt={appt} onDone={() => setEditing(false)} />
            {editing && <Button small variant="ghost" title="Cancel" style={{ marginTop: 6 }} onPress={() => setEditing(false)} />}
          </>
        ) : hasLink ? (
          <>
            <MeetingDetails link={appt.meetingLink} passcode={appt.meetingPasscode} />
            {booked && <Button title="Open meeting" icon="open-outline" style={{ marginTop: 16 }} onPress={() => openLink(appt.meetingLink)} />}
          </>
        ) : (
          <Text style={[styles.muted, { marginTop: 8 }]}>
            {booked ? `${other?.name ?? 'Your therapist'} will add the meeting link before the session. You’ll get a notification when it’s ready.` : 'No meeting link was added for this session.'}
          </Text>
        )}
      </Card>

      <Card style={{ marginTop: 12 }}>
        {[
          ['home-outline', 'Find a quiet, private place where you can talk freely.'],
          ['wifi-outline', 'Check your connection, camera and microphone a few minutes early.'],
          ['lock-closed-outline', 'Sessions are never recorded without consent.'],
        ].map(([icon, text]) => (
          <Row key={icon} gap={10} style={{ paddingVertical: 6, alignItems: 'flex-start' }}>
            <Ionicons name={icon} size={18} color={colors.muted} />
            <Text style={[styles.body, { flex: 1 }]}>{text}</Text>
          </Row>
        ))}
      </Card>

      {other?.id && <Button variant="outline" icon="chatbubble-ellipses-outline" title={`Message ${other.name}`} style={{ marginTop: 16 }} onPress={() => router.push(`/messages/${other.id}`)} />}
    </Screen>
  );
}
