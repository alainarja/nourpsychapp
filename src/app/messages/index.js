import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Avatar, Card, EmptyState, Header, QueryView, Row, Screen, SectionTitle, styles } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useApi } from '../../api/hooks';
import { colors, radius } from '../../theme';
import { messageTime } from '../../utils/chat';

export default function Messages() {
  const { user } = useAuth();
  const [picking, setPicking] = useState(false);
  const threadsQ = useApi('/me/threads', { refetchInterval: 30000 });
  // People you can message: the other side of your booked or completed sessions.
  const contactsQ = useApi(picking ? '/me/contacts' : null);
  const threads = (threadsQ.data?.items ?? []).filter((t) => t.with);
  const contacts = contactsQ.data?.items ?? [];

  return (
    <Screen>
      <Header
        title="Messages"
        subtitle={user.role === 'pro' ? 'Secure messages with your clients.' : 'Secure messages with your care team.'}
        back
        right={
          <Pressable onPress={() => setPicking((p) => !p)} hitSlop={10} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={picking ? 'close' : 'create-outline'} size={20} color={colors.white} />
          </Pressable>
        }
      />

      <Row style={{ backgroundColor: colors.primarySoft, padding: 12, borderRadius: radius.md, alignItems: 'flex-start' }}>
        <Ionicons name="lock-closed-outline" size={16} color={colors.primary} style={{ marginTop: 2 }} />
        <Text style={[styles.muted, { flex: 1, color: colors.primary }]}>
          Messages are private between you and {user.role === 'pro' ? 'your client' : 'your therapist'}.
          {user.role === 'client' ? ' Not for emergencies — ' : ''}
          {user.role === 'client' && <Text style={[styles.link, { fontSize: 13 }]} onPress={() => router.push('/crisis')}>Get help now</Text>}
        </Text>
      </Row>

      {picking && (
        <>
          <SectionTitle>New message</SectionTitle>
          {contactsQ.isLoading ? <QueryView query={contactsQ} /> : contacts.length === 0 ? (
            <Text style={styles.muted}>
              {user.role === 'pro' ? 'Clients appear here once they book with you.' : 'You can message a professional after booking a session.'}
            </Text>
          ) : (
            <Card style={{ paddingVertical: 4 }}>
              {contacts.map((c) => (
                <Pressable key={c.id} onPress={() => { setPicking(false); router.push(`/messages/${c.id}`); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
                  <Avatar name={c.name} size={38} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.h3}>{c.name}</Text>
                    {!!c.title && <Text style={styles.muted}>{c.title}</Text>}
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.faint} />
                </Pressable>
              ))}
            </Card>
          )}
        </>
      )}

      <SectionTitle>Conversations</SectionTitle>
      {threadsQ.isLoading || threadsQ.error ? <QueryView query={threadsQ} /> : threads.length === 0 ? (
        <EmptyState icon="chatbubbles-outline" title="No messages yet" message="Start a conversation with someone you have a session with." action="New message" onAction={() => setPicking(true)} />
      ) : (
        <View style={{ gap: 10 }}>
          {threads.map((t) => {
            const other = t.with;
            const mine = t.last.fromMe;
            return (
              <Card key={other.id} onPress={() => router.push(`/messages/${other.id}`)} style={{ paddingVertical: 12 }}>
                <Row gap={12}>
                  <Avatar name={other?.name ?? '?'} size={46} />
                  <View style={{ flex: 1 }}>
                    <Row style={{ justifyContent: 'space-between' }}>
                      <Text style={[styles.h3, { flexShrink: 1 }]} numberOfLines={1}>{other?.name ?? 'Unknown'}</Text>
                      <Text style={[styles.muted, { fontSize: 12 }]}>{messageTime(t.last.createdAt)}</Text>
                    </Row>
                    <Row style={{ justifyContent: 'space-between', marginTop: 2 }}>
                      <Text style={[styles.muted, { flex: 1 }, t.unread > 0 && { color: colors.text, fontWeight: '600' }]} numberOfLines={1}>
                        {mine ? 'You: ' : ''}{t.last.text}
                      </Text>
                      {t.unread > 0 && (
                        <View style={{ minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 }}>
                          <Text style={{ color: colors.white, fontSize: 11, fontWeight: '700' }}>{t.unread}</Text>
                        </View>
                      )}
                    </Row>
                  </View>
                </Row>
              </Card>
            );
          })}
        </View>
      )}
    </Screen>
  );
}
