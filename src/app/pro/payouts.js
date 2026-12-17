// Payouts: the Shift & Thrive team sends payouts by bank transfer from the admin portal.
// Here the therapist sees their balance and payout history and keeps their bank details up to date.
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { useApi } from '../../api/hooks';
import { money } from '../../components/pro/money';
import { Badge, Button, Card, ChipGroup, EmptyState, Header, Input, Loading, Row, Screen, SectionTitle, styles } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { colors } from '../../theme';
import { notify } from '../../utils/alert';
import { isValidIban } from '../../utils/iban';

const SCHEDULES = [{ value: 'weekly', label: 'Weekly' }, { value: 'monthly', label: 'Monthly' }];
const STATUS = { paid: ['Paid', 'success'], processing: ['On its way', 'primary'], failed: ['Failed', 'danger'], cancelled: ['Cancelled', 'muted'] };

export default function Payouts() {
  const { user, updateProfile } = useAuth();
  const q = useApi('/pro/earnings?limit=50');
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ holder: '', bank: '', iban: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!user) return null;
  const method = user.payoutMethod;
  const balance = q.data?.earnings.balance;
  const history = q.data?.payouts.items ?? [];

  const startEdit = () => {
    setForm({ holder: method?.holder ?? user.name, bank: method?.bank ?? '', iban: '' });
    setError('');
    setEditing(true);
  };

  const saveMethod = async () => {
    if (!form.holder.trim() || !form.bank.trim()) return setError('Account holder and bank name are required.');
    if (!isValidIban(form.iban)) return setError('That IBAN does not look valid. Check the country code and digits.');
    const iban = form.iban.replace(/\s+/g, '').toUpperCase();
    setBusy(true);
    try {
      // The server keeps only the last 4 digits of the IBAN.
      await updateProfile({ payoutMethod: { holder: form.holder.trim(), bank: form.bank.trim(), iban, country: iban.slice(0, 2) } });
      setEditing(false);
      notify('Payout method saved');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const setSchedule = (v) => updateProfile({ payoutSchedule: v }).catch((e) => notify('Couldn’t save', e.message));

  return (
    <Screen>
      <Header title="Payouts" subtitle="Get paid for your sessions and products." back />

      <Card style={{ alignItems: 'center', paddingVertical: 22, marginBottom: 14 }}>
        <Text style={styles.muted}>{balance < 0 ? 'You owe Shift & Thrive' : 'Balance owed to you'}</Text>
        {q.isLoading ? <Loading style={{ paddingVertical: 12 }} /> : (
          <Text style={{ fontSize: 38, fontWeight: '700', color: balance < 0 ? colors.danger : colors.primary, marginVertical: 4 }}>{balance == null ? '—' : money(Math.abs(balance))}</Text>
        )}
        <Text style={[styles.muted, { textAlign: 'center' }]}>The Shift & Thrive team sends payouts by bank transfer{method ? ` to ${method.bank} ••${method.ibanLast4}` : ''}.</Text>
      </Card>

      <SectionTitle action={!editing ? (method ? 'Change' : 'Add') : null} onAction={startEdit}>Payout method</SectionTitle>
      {editing ? (
        <Card>
          <Input label="Account holder" value={form.holder} onChangeText={(v) => setForm((f) => ({ ...f, holder: v }))} />
          <Input label="Bank name" placeholder="e.g. Bank Audi" value={form.bank} onChangeText={(v) => setForm((f) => ({ ...f, bank: v }))} />
          <Input label="IBAN" placeholder="LB62 0999 0000 0001 0019 0122 9114" autoCapitalize="characters" value={form.iban} onChangeText={(v) => setForm((f) => ({ ...f, iban: v }))} />
          {!!error && <Text style={{ color: colors.danger, marginBottom: 10 }}>{error}</Text>}
          <Row>
            <Button small variant="outline" title="Cancel" style={{ flex: 1 }} onPress={() => setEditing(false)} />
            <Button small title="Save" style={{ flex: 1 }} onPress={saveMethod} loading={busy} />
          </Row>
        </Card>
      ) : method ? (
        <Card>
          <Row gap={12}>
            <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="business-outline" size={22} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.body, { fontWeight: '700' }]}>{method.bank}</Text>
              <Text style={styles.muted}>{method.holder} · IBAN {method.country} •••• {method.ibanLast4}</Text>
            </View>
          </Row>
        </Card>
      ) : (
        <EmptyState icon="card-outline" title="No payout method" message="Add a bank account to receive your earnings." action="Add bank account" onAction={startEdit} />
      )}

      <SectionTitle>Preferred schedule</SectionTitle>
      <ChipGroup options={SCHEDULES} value={user.payoutSchedule ?? 'monthly'} onChange={setSchedule} />

      <SectionTitle>History</SectionTitle>
      {q.isLoading ? null : history.length === 0 ? (
        <EmptyState icon="time-outline" title="No payouts yet" />
      ) : (
        <Card style={{ paddingVertical: 4 }}>
          {history.map((p, i) => {
            const [label, tone] = STATUS[p.status] ?? [p.status, 'muted'];
            return (
              <Row key={p.id} style={{ paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border, justifyContent: 'space-between' }}>
                <View>
                  <Text style={[styles.body, { fontWeight: '700' }]}>{money(p.amount)}</Text>
                  <Text style={styles.muted}>{new Date(p.createdAt).toLocaleDateString()}{p.ibanLast4 ? ` · ••${p.ibanLast4}` : ''}</Text>
                </View>
                <Badge label={label} tone={tone} />
              </Row>
            );
          })}
        </Card>
      )}
    </Screen>
  );
}
