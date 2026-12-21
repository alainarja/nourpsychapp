// "Record payment" button that opens a small inline form (amount + method). Payments happen
// offline; the therapist records what they received for a session or a marketplace order.
import { useState } from 'react';
import { View } from 'react-native';
import { Button, ChipGroup, Input, Row } from '../ui';

const METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'bank_transfer', label: 'Bank transfer' },
  { value: 'card_terminal', label: 'Card terminal' },
  { value: 'other', label: 'Other' },
];

// onSave({ amount, method }) should throw (or reject) when saving fails, so the form stays open.
export function RecordPayment({ outstanding, onSave, style }) {
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  if (!(outstanding > 0)) return null;
  if (!form) {
    return <Button small variant="outline" title="Record payment" icon="cash-outline" style={[{ marginTop: 12 }, style]} onPress={() => setForm({ amount: String(outstanding), method: 'cash' })} />;
  }
  const save = async () => {
    setBusy(true);
    try {
      await onSave({ amount: Number(form.amount), method: form.method });
      setForm(null);
    } catch {
      // the caller shows the error
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={[{ marginTop: 12 }, style]}>
      <Input label="Amount received (USD)" keyboardType="decimal-pad" value={form.amount} onChangeText={(amount) => setForm({ ...form, amount })} />
      <ChipGroup small options={METHODS} value={form.method} onChange={(method) => setForm({ ...form, method })} />
      <Row style={{ marginTop: 10 }}>
        <Button small variant="outline" title="Cancel" style={{ flex: 1 }} onPress={() => setForm(null)} />
        <Button small title="Save payment" icon="cash-outline" style={{ flex: 1 }} loading={busy} disabled={busy || !(Number(form.amount) > 0)} onPress={save} />
      </Row>
    </View>
  );
}
