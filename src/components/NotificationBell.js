import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { useApi } from '../api/hooks';
import { colors } from '../theme';

function CountBadge({ count }) {
  if (!count) return null;
  return (
    <View style={{ position: 'absolute', top: -2, right: -2, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}>
      <Text style={{ color: colors.white, fontSize: 10, fontWeight: '700' }}>{count > 9 ? '9+' : count}</Text>
    </View>
  );
}

const circle = { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' };

// Header icon → /notifications, with unread count.
export function NotificationBell() {
  const { user } = useAuth();
  // Polled so new bookings and replies show up while the app is open.
  const { data } = useApi(user ? '/me/notifications?limit=1' : null, { refetchInterval: 60000 });
  const unread = data?.unread ?? 0;
  return (
    <Pressable onPress={() => router.push('/notifications')} hitSlop={8} style={circle} accessibilityLabel={`Notifications, ${unread} unread`}>
      <Ionicons name="notifications-outline" size={20} color={colors.primary} />
      <CountBadge count={unread} />
    </Pressable>
  );
}

// Header icon → /messages, with unread count.
export function MessagesButton() {
  const { user } = useAuth();
  const canMessage = user?.role === 'client' || user?.role === 'pro';
  const { data } = useApi(canMessage ? '/me/threads' : null, { refetchInterval: 60000 });
  const unread = (data?.items ?? []).reduce((n, t) => n + t.unread, 0);
  if (!canMessage) return null;
  return (
    <Pressable onPress={() => router.push('/messages')} hitSlop={8} style={circle} accessibilityLabel={`Messages, ${unread} unread`}>
      <Ionicons name="chatbubble-ellipses-outline" size={20} color={colors.primary} />
      <CountBadge count={unread} />
    </Pressable>
  );
}
