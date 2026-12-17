import { Redirect, Stack, useSegments } from 'expo-router';
import { HOME_BY_ROLE, isPendingPro, onboardingRoute, useAuth } from '../context/AuthContext';
import { colors } from '../theme';

// Screens an unapproved therapist may open while waiting for approval.
const PENDING_PRO_SCREENS = ['verification', 'profile'];

// Stack navigator for one role's area; bounces anyone who isn't signed in, onboarded and of that role.
export function RoleStack({ role }) {
  const { user } = useAuth();
  const segments = useSegments();
  const gate = onboardingRoute(user);
  if (gate) return <Redirect href={gate} />;
  if (user.role !== role) return <Redirect href={HOME_BY_ROLE[user.role] ?? '/welcome'} />;
  if (isPendingPro(user) && !PENDING_PRO_SCREENS.includes(segments[1])) return <Redirect href="/pro/verification" />;
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />;
}
