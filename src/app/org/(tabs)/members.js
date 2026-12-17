import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { api, useApi, useInvalidate } from '../../../api/hooks';
import { Avatar, Button, Card, EmptyState, Header, Input, QueryView, Row, Screen, Segmented, styles } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import { colors } from '../../../theme';
import { confirm, notify } from '../../../utils/alert';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// The organization's member list. Per-person usage is never shown (privacy).
export default function Members() {
  const { user: org } = useAuth();
  const invalidate = useInvalidate();
  const q = useApi(org ? '/org/members' : null);
  const [tab, setTab] = useState('active');
  const [term, setTerm] = useState('');
  const [inviting, setInviting] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', department: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!org) return null;
  const members = q.data?.items ?? [];
  const count = (s) => members.filter((m) => m.status === s).length;
  const counts = { active: count('active'), invited: count('invited'), inactive: count('inactive') };
  const seats = org.seats ?? 0;
  const seatsLeft = seats - counts.active - counts.invited;
  const t = term.trim().toLowerCase();
  const list = members
    .filter((m) => m.status === tab)
    .filter((m) => !t || m.name.toLowerCase().includes(t) || m.email.toLowerCase().includes(t) || (m.department ?? '').toLowerCase().includes(t));

  const refresh = () => invalidate('/org/members', '/org/dashboard');

  const invite = async () => {
    setError('');
    const email = form.email.trim().toLowerCase();
    if (!form.name.trim()) return setError('Enter the member’s name.');
    if (!EMAIL_RE.test(email)) return setError('Enter a valid work email.');
    setBusy(true);
    try {
      const m = await api('POST', '/org/members', { name: form.name.trim(), email, ...(form.department.trim() ? { department: form.department.trim() } : {}) });
      setForm({ name: '', email: '', department: '' });
      setInviting(false);
      setTab(m.status);
      refresh();
      notify(
        m.status === 'active' ? 'Member added' : 'Member invited',
        m.status === 'active'
          ? `${m.name} already has a Shift & Thrive account and is now covered.`
          : `${m.name} will be covered as soon as they sign up with ${m.email}.`,
      );
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const setActive = async (m, active) => {
    try {
      await api('PUT', `/org/members/${encodeURIComponent(m.id)}/active`, { active });
      refresh();
    } catch (e) {
      notify('Couldn’t update member', e.message);
    }
  };

  const deactivate = (m) => confirm(
    'Deactivate member?',
    `${m.name} loses access to sponsored care. Their personal account and history stay private and are not deleted.`,
    () => setActive(m, false),
    'Deactivate',
    true,
  );

  const remove = (m) => confirm(
    m.status === 'invited' ? 'Revoke invitation?' : 'Remove member?',
    m.status === 'invited' ? `${m.email} will no longer be covered when they sign up.` : `${m.name} is removed from your list and loses sponsored care. Their personal account stays private.`,
    async () => {
      try {
        await api('DELETE', `/org/members/${encodeURIComponent(m.id)}`);
        refresh();
      } catch (e) {
        notify('Couldn’t remove member', e.message);
      }
    },
    m.status === 'invited' ? 'Revoke' : 'Remove',
    true,
  );

  return (
    <Screen>
      <Header
        title="Members"
        subtitle={`${Math.max(0, seatsLeft)} of ${seats} seats available`}
        right={!inviting && <Button small icon="person-add-outline" title="Invite" onPress={() => setInviting(true)} />}
      />

      {inviting && (
        <Card style={{ marginBottom: 14 }}>
          <Text style={[styles.h3, { marginBottom: 10 }]}>Invite a team member</Text>
          <Input icon="person-outline" placeholder="Full name" value={form.name} onChangeText={(v) => setForm((f) => ({ ...f, name: v }))} />
          <Input icon="mail-outline" placeholder="Work email" autoCapitalize="none" keyboardType="email-address" value={form.email} onChangeText={(v) => setForm((f) => ({ ...f, email: v }))} />
          <Input icon="briefcase-outline" placeholder="Department (optional)" value={form.department} onChangeText={(v) => setForm((f) => ({ ...f, department: v }))} />
          <Text style={[styles.muted, { marginBottom: 10 }]}>They’re covered as soon as they sign up to Shift & Thrive with this email.</Text>
          {!!error && <Text style={{ color: colors.danger, marginBottom: 10 }}>{error}</Text>}
          <Row>
            <Button small variant="outline" title="Cancel" style={{ flex: 1 }} onPress={() => { setInviting(false); setError(''); }} />
            <Button small title="Add member" icon="send-outline" style={{ flex: 1 }} onPress={invite} loading={busy} />
          </Row>
        </Card>
      )}

      <Segmented
        value={tab}
        onChange={setTab}
        style={{ marginBottom: 12 }}
        options={[
          { value: 'active', label: `Active (${counts.active})` },
          { value: 'invited', label: `Invited (${counts.invited})` },
          { value: 'inactive', label: `Inactive (${counts.inactive})` },
        ]}
      />
      <Input icon="search-outline" placeholder="Search name, email or department" value={term} onChangeText={setTerm} autoCapitalize="none" />

      <QueryView query={q}>
        {list.length === 0 ? (
          <EmptyState icon="people-outline" title={{ active: 'No active members', invited: 'No pending invitations', inactive: 'No inactive members' }[tab]} />
        ) : list.map((m) => (
          <Card key={m.id} style={{ marginBottom: 8, paddingVertical: 12 }}>
            <Row gap={12}>
              <Avatar name={m.name} size={40} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.body, { fontWeight: '600' }]}>{m.name}</Text>
                <Text style={styles.muted} numberOfLines={1}>{m.email}{m.department ? ` · ${m.department}` : ''}</Text>
                {m.status === 'invited' && !!m.lastInvitedAt && <Text style={styles.muted}>Invited {new Date(m.lastInvitedAt).toLocaleDateString()}</Text>}
              </View>
              {m.status === 'inactive' ? (
                <Button small variant="secondary" title="Reactivate" onPress={() => setActive(m, true)} />
              ) : m.status === 'active' ? (
                <Pressable hitSlop={8} onPress={() => deactivate(m)} style={{ padding: 6 }} accessibilityLabel="Deactivate">
                  <Ionicons name="pause-circle-outline" size={20} color={colors.tan} />
                </Pressable>
              ) : null}
              <Pressable hitSlop={8} onPress={() => remove(m)} style={{ padding: 6 }} accessibilityLabel="Remove">
                <Ionicons name={m.status === 'invited' ? 'close-circle-outline' : 'person-remove-outline'} size={20} color={colors.danger} />
              </Pressable>
            </Row>
          </Card>
        ))}
      </QueryView>

      <Card style={{ marginTop: 10, backgroundColor: colors.primarySoft, borderColor: colors.primarySoft }}>
        <Row style={{ alignItems: 'flex-start' }}>
          <Ionicons name="lock-closed-outline" size={18} color={colors.primary} />
          <Text style={[styles.muted, { flex: 1, color: colors.text }]}>
            You only see your member list. Who uses care, and how often, stays private — see totals on the dashboard.
          </Text>
        </Row>
      </Card>
    </Screen>
  );
}
