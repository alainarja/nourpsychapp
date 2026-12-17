import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useApi } from '../../../api/hooks';
import { Avatar, Card, EmptyState, Header, Input, QueryView, Row, Screen, Segmented, styles } from '../../../components/ui';
import { colors } from '../../../theme';
import { shortDate } from '../../../utils/date';

export default function Clients() {
  const q = useApi('/pro/clients');
  const clients = useMemo(() => q.data?.items ?? [], [q.data]);
  const [tab, setTab] = useState('active');
  const [query, setQuery] = useState('');

  const active = useMemo(() => clients.filter((c) => c.active), [clients]);
  const past = useMemo(() => clients.filter((c) => !c.active), [clients]);
  const list = useMemo(() => {
    const s = query.trim().toLowerCase();
    return (tab === 'active' ? active : past).filter((c) => !s || c.name.toLowerCase().includes(s) || c.concern?.toLowerCase().includes(s));
  }, [tab, query, active, past]);

  return (
    <Screen>
      <Header title="My Clients" subtitle="Manage and support your clients." />
      <Segmented
        value={tab}
        onChange={setTab}
        style={{ marginBottom: 12 }}
        options={[{ value: 'active', label: `Active (${active.length})` }, { value: 'past', label: `Past (${past.length})` }]}
      />
      <Input icon="search-outline" placeholder="Search clients..." value={query} onChangeText={setQuery} />

      {q.isLoading || q.error ? <QueryView query={q} /> : list.length === 0 ? (
        <EmptyState
          icon="people-outline"
          title={query ? 'No matches' : tab === 'active' ? 'No active clients yet' : 'No past clients'}
          message={query ? 'Try a different name.' : 'Clients appear here once they book a session with you.'}
        />
      ) : (
        <Card style={{ paddingVertical: 4 }}>
          {list.map((c, i) => (
            <Pressable key={c.id} onPress={() => router.push(`/pro/client/${c.id}`)}>
              <Row gap={12} style={{ paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
                <Avatar name={c.name} size={46} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.body, { fontWeight: '700', color: colors.primary }]}>{c.name}</Text>
                  {!!c.concern && <Text style={styles.muted}>{[c.concern, c.approach].filter(Boolean).join(' - ')}</Text>}
                  <Text style={[styles.muted, { fontSize: 12 }]}>
                    {c.lastSession ? `Last session: ${shortDate(c.lastSession)}` : 'No sessions yet'}
                    {c.nextSession ? ` · Next: ${shortDate(c.nextSession)}` : ''}
                  </Text>
                </View>
              </Row>
            </Pressable>
          ))}
        </Card>
      )}
    </Screen>
  );
}
