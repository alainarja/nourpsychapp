import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { Calendar, TimeSlots } from '../../../components/Calendar';
import { Stars } from '../../../components/Stars';
import { Avatar, Button, Card, Chip, EmptyState, Header, Loading, Rating, Row, Screen, SectionTitle, Segmented, styles } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import { api, useApi, useInvalidate } from '../../../api/hooks';
import { colors } from '../../../theme';
import { notify } from '../../../utils/alert';
import { addDays, dateKey, longDate, shortDate, timeLabel } from '../../../utils/date';

export default function TherapistBooking() {
  const { id, reschedule } = useLocalSearchParams();
  useAuth();
  const invalidate = useInvalidate();
  const detail = useApi(`/pros/${encodeURIComponent(id)}`);
  const pro = detail.data?.pro;
  // Free slots for the next 31 days, in one request.
  const slotsQ = useApi(pro ? `/pros/${encodeURIComponent(id)}/slots?from=${dateKey()}&days=31` : null);
  const freeByDay = useMemo(() => slotsQ.data?.days ?? {}, [slotsQ.data]);

  const modes = pro?.sessionTypes?.length ? pro.sessionTypes : ['online'];
  const [mode, setMode] = useState(modes[0]);
  const [pickedDate, setDate] = useState(null);
  const [time, setTime] = useState(null);
  const [busy, setBusy] = useState(false);

  // Until the client picks a day, show the first day that still has a free slot.
  const date = pickedDate ?? (slotsQ.data ? Object.keys(freeByDay).find((k) => freeByDay[k].length) ?? dateKey() : null);

  const proReviews = detail.data?.reviews ?? [];
  // Messaging opens once there's a booked or completed session between the two.
  const canMessage = !!detail.data?.canMessage;

  const slots = useMemo(
    () => (date ? (freeByDay[date] ?? []).map((t) => ({ value: t, label: timeLabel(t) })) : []),
    [date, freeByDay],
  );

  if (!pro) {
    return (
      <Screen>
        <Header title="Book a Session" back />
        {detail.isLoading ? <Loading /> : <EmptyState title="Professional not found" message={detail.error?.message} />}
      </Screen>
    );
  }

  const today = new Date(new Date().setHours(0, 0, 0, 0));
  const lastDay = addDays(today, 30);
  const isDisabled = (d) => d < today || d > lastDay || !(freeByDay[dateKey(d)]?.length ?? pro.availability?.[d.getDay()]?.length);

  const book = async () => {
    // New bookings go through checkout; reschedules keep the original payment.
    if (!reschedule) {
      router.push({ pathname: '/checkout', params: { type: 'session', proId: pro.id, date, time, mode } });
      return;
    }
    setBusy(true);
    try {
      await api('POST', `/appointments/${encodeURIComponent(reschedule)}/reschedule`, { date, time });
      invalidate('/me/appointments', `/pros/${id}`);
      notify('Session rescheduled', `${pro.name}\n${longDate(date)} at ${timeLabel(time)} · ${mode === 'online' ? 'Online' : 'In-person'}`);
      router.replace('/client/therapy');
    } catch (e) {
      notify('Could not reschedule', e.message);
      invalidate(`/pros/${id}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      footer={
        <View style={{ padding: 16, paddingBottom: 24, backgroundColor: colors.bg }}>
          <Button
            title={time ? (reschedule ? `Reschedule to ${timeLabel(time)}` : `Continue · ${timeLabel(time)} · $${pro.price}`) : 'Select a time'}
            disabled={!time || !date}
            loading={busy}
            onPress={book}
          />
        </View>
      }
    >
      <Header title={reschedule ? 'Reschedule' : 'Book a Session'} back />

      <Row gap={14} style={{ alignItems: 'flex-start' }}>
        <Avatar name={pro.name} size={76} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.h2, { fontSize: 20 }]}>{pro.name}</Text>
          <Text style={styles.muted}>{pro.title}</Text>
          <View style={{ marginTop: 4 }}><Rating value={pro.rating} count={pro.reviews != null ? `${pro.reviews} reviews` : null} /></View>
          <Text style={[styles.muted, { marginTop: 4 }]}>${pro.price} · {pro.sessionLength ?? 45} min session</Text>
        </View>
      </Row>

      {!pro.verified && (
        <Row style={{ marginTop: 12, backgroundColor: colors.tanSoft, padding: 10, borderRadius: 10 }}>
          <Ionicons name="information-circle-outline" size={18} color={colors.tan} />
          <Text style={[styles.muted, { flex: 1 }]}>This professional’s license is not yet verified.</Text>
        </Row>
      )}

      <Row style={{ marginTop: 14 }}>
        <Button
          small
          variant="outline"
          icon="chatbubble-ellipses-outline"
          title="Message"
          style={{ flex: 1 }}
          disabled={!canMessage}
          onPress={() => router.push(`/messages/${pro.id}`)}
        />
      </Row>
      {!canMessage && <Text style={[styles.muted, { marginTop: 4 }]}>You can message after booking a session.</Text>}

      {!!pro.specialties?.length && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 14 }}>
          {pro.specialties.map((s) => <Chip key={s} label={s} small />)}
        </View>
      )}

      {!!pro.about && <Text style={[styles.body, { marginTop: 14 }]}>{pro.about}</Text>}
      {!!pro.languages?.length && (
        <Row style={{ marginTop: 8 }} gap={6}>
          <Ionicons name="language-outline" size={16} color={colors.muted} />
          <Text style={styles.muted}>{pro.languages.join(', ')}</Text>
        </Row>
      )}

      <SectionTitle>{`Reviews${pro.reviews ? ` (${pro.reviews})` : ''}`}</SectionTitle>
      {proReviews.length === 0 ? (
        <Text style={styles.muted}>No written reviews yet.</Text>
      ) : (
        <View style={{ gap: 10 }}>
          {proReviews.slice(0, 3).map((r) => {
            return (
              <Card key={r.id} style={{ padding: 14 }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Text style={[styles.body, { fontWeight: '600' }]}>{r.by === 'Anonymous' ? 'Verified client' : r.by}</Text>
                  <Text style={[styles.muted, { fontSize: 12 }]}>{shortDate(dateKey(new Date(r.createdAt)))}</Text>
                </Row>
                <View style={{ marginTop: 4 }}><Stars value={r.rating} size={14} center={false} /></View>
                {!!r.text && <Text style={[styles.body, { marginTop: 6 }]}>{r.text}</Text>}
                {!!r.reply && (
                  <View style={{ marginTop: 8, padding: 10, borderRadius: 10, backgroundColor: colors.primarySoft }}>
                    <Text style={[styles.label, { color: colors.primary, marginBottom: 2 }]}>Reply from {pro.name}</Text>
                    <Text style={styles.muted}>{r.reply}</Text>
                  </View>
                )}
              </Card>
            );
          })}
        </View>
      )}

      <Segmented
        style={{ marginTop: 18 }}
        value={mode}
        onChange={setMode}
        options={modes.map((m) => ({ value: m, label: m === 'online' ? 'Online' : 'In-person' }))}
      />

      <Card style={{ marginTop: 16 }}>
        {date && (
          <Calendar
            selected={date}
            onSelect={(k) => { setDate(k); setTime(null); }}
            isDisabled={isDisabled}
          />
        )}
      </Card>

      <Text style={[styles.h3, { marginTop: 18, marginBottom: 10 }]}>{date ? longDate(date) : 'Available times'}</Text>
      <TimeSlots slots={slots} value={time} onChange={setTime} />
      <Row style={{ marginTop: 14, alignItems: 'flex-start' }}>
        <Ionicons name="time-outline" size={16} color={colors.muted} style={{ marginTop: 2 }} />
        <Text style={[styles.muted, { flex: 1 }]}>Free cancellation up to {pro.cancellationHours ?? 24}h before the session.</Text>
      </Row>
    </Screen>
  );
}
