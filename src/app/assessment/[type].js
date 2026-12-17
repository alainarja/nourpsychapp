import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Badge, Button, Card, EmptyState, Header, Screen, styles } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { ASSESSMENTS, bandFor } from '../../data/assessments';
import { api, useInvalidate } from '../../api/hooks';
import { notify } from '../../utils/alert';
import { colors, radius } from '../../theme';

// In-session scoring by a professional (?clientId=...). Clients don't self-assess.
export default function Assessment() {
  const { type, clientId } = useLocalSearchParams();
  useAuth();
  const invalidate = useInvalidate();
  const a = ASSESSMENTS[type];
  const [busy, setBusy] = useState(false);
  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);

  if (!a || !clientId) return <Screen><Header title="Assessment" back /><EmptyState title="Assessment not found" /></Screen>;

  const done = Object.keys(answers).length === a.questions.length;

  const submit = async () => {
    setBusy(true);
    try {
      // The server scores it, so the result matches the client record.
      const saved = await api('POST', `/pro/clients/${encodeURIComponent(clientId)}/assessments`, { type: a.id, answers: a.questions.map((_, i) => answers[i]) });
      const risk = saved.risk ?? (a.riskItem != null && answers[a.riskItem] > 0);
      invalidate(`/pro/clients/${clientId}`);
      setResult({ score: saved.score, band: bandFor(a, saved.score), risk });
    } catch (e) {
      notify('Couldn’t save the result', e.message);
    } finally {
      setBusy(false);
    }
  };

  if (result) {
    const max = a.questions.length * 3;
    return (
      <Screen>
        <Header title={a.title} back />
        <Card style={{ alignItems: 'center', paddingVertical: 28 }}>
          <Text style={styles.muted}>Total score</Text>
          <Text style={{ fontSize: 48, fontWeight: '700', color: colors.primary }}>{result.score}<Text style={{ fontSize: 20, color: colors.muted }}> / {max}</Text></Text>
          <Badge label={result.band.label} tone={result.band.tone} />
          <Text style={[styles.muted, { textAlign: 'center', marginTop: 14 }]}>
            This is a screening tool, not a diagnosis. Result saved to the client record.
          </Text>
        </Card>
        {result.risk && (
          <Card style={{ marginTop: 16, backgroundColor: colors.dangerSoft, borderColor: colors.dangerSoft }}>
            <Text style={[styles.h3, { color: colors.danger }]}>Risk item endorsed</Text>
            <Text style={[styles.body, { marginTop: 6 }]}>
              The client endorsed thoughts of self-harm (item 9). Complete a risk assessment and safety plan.
            </Text>
          </Card>
        )}
        <Button title="Done" style={{ marginTop: 20 }} onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen footer={<View style={{ padding: 16, paddingBottom: 24 }}><Button title="See result" disabled={!done} loading={busy} onPress={submit} /></View>}>
      <Header title={a.title} subtitle={a.prompt} back />
      {a.questions.map((q, i) => (
        <Card key={i} style={{ marginBottom: 12 }}>
          <Text style={[styles.body, { fontWeight: '600', marginBottom: 10 }]}>{i + 1}. {q}</Text>
          <View style={{ gap: 6 }}>
            {a.options.map((o) => {
              const active = answers[i] === o.value;
              return (
                <Pressable
                  key={o.value}
                  onPress={() => setAnswers((s) => ({ ...s, [i]: o.value }))}
                  style={{ padding: 10, borderRadius: radius.sm, borderWidth: 1, borderColor: active ? colors.primary : colors.border, backgroundColor: active ? colors.primarySoft : colors.card }}
                >
                  <Text style={{ color: active ? colors.primary : colors.text, fontWeight: active ? '700' : '400' }}>{o.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </Card>
      ))}
    </Screen>
  );
}
