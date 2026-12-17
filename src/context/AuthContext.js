// Signed-in user and account actions, backed by the API (admin-portal /api/v1).
// Screens use the same functions as before; the server now enforces every rule.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, loadTokens, saveTokens, setSignedOutHandler } from '../api/client';
import { queryClient } from '../api/hooks';

const AuthContext = createContext(null);

export const HOME_BY_ROLE = { client: '/client', pro: '/pro', org: '/org' };

// Where a signed-in user must go before reaching their home (null = nothing pending).
export function onboardingRoute(user) {
  if (!user) return '/welcome';
  if (!user.emailVerified) return '/verify-email';
  if (!user.consentedAt) return '/consent';
  return null;
}

// A therapist who isn't approved yet only has the approval area.
export const isPendingPro = (user) => user?.role === 'pro' && !user.verified;

export const homeFor = (user) => onboardingRoute(user) ?? (isPendingPro(user) ? '/pro/verification' : HOME_BY_ROLE[user.role] ?? '/welcome');

export function AuthProvider({ children }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState(null);
  const [account, setAccount] = useState({}); // extras from GET /me: employerPlan, consentsNeeded
  const challenge = useRef(null); // two-step sign-in in progress
  const [pending2FA, setPending2FA] = useState(false);

  const clear = useCallback(async () => {
    await saveTokens(null);
    queryClient.clear();
    setUser(null);
    setAccount({});
  }, []);

  const refreshUser = useCallback(async () => {
    const { user: me, ...extra } = await api('GET', '/me');
    setUser(me);
    setAccount(extra);
    return me;
  }, []);

  useEffect(() => {
    setSignedOutHandler(() => { queryClient.clear(); setUser(null); setAccount({}); });
    (async () => {
      try {
        if (await loadTokens()) await refreshUser();
      } catch {
        await clear(); // expired or unreachable: start signed out
      } finally {
        setReady(true);
      }
    })();
  }, [refreshUser, clear]);

  const startSession = useCallback(async (res) => {
    await saveTokens(res);
    queryClient.clear();
    return refreshUser();
  }, [refreshUser]);

  const signUp = useCallback(async ({ name, email, password, role, proType, title, license, phone }) => {
    const res = await api('POST', '/auth/sign-up', { name, email, password, role, proType, title, license, phone }, { auth: false });
    return startSession(res);
  }, [startSession]);

  // Resolves to the user, or to { needs2FA: true } when a code is required first.
  const signIn = useCallback(async (email, password) => {
    const res = await api('POST', '/auth/sign-in', { email: email.trim(), password }, { auth: false });
    if (res.needsTwoFactor) {
      challenge.current = res.challengeId;
      setPending2FA(true);
      return { needs2FA: true };
    }
    return startSession(res);
  }, [startSession]);

  const verifyTwoFactor = useCallback(async (code) => {
    if (!challenge.current) throw new Error('Your sign-in expired. Please sign in again.');
    const res = await api('POST', '/auth/two-factor', { challengeId: challenge.current, code: code.trim() }, { auth: false });
    challenge.current = null;
    setPending2FA(false);
    return startSession(res);
  }, [startSession]);

  // First sign-in for therapists and organizations added by Shift & Thrive.
  const signInWithSetupCode = useCallback(async (email, code, password) => {
    const res = await api('POST', '/auth/setup-code', { email: email.trim(), code: code.trim().toUpperCase(), password }, { auth: false });
    return startSession(res);
  }, [startSession]);

  const verifyEmail = useCallback(async (code) => {
    await api('POST', '/auth/verify-email', { code: code.trim() });
    return refreshUser();
  }, [refreshUser]);

  const resendEmailCode = useCallback(() => api('POST', '/auth/verify-email/resend'), []);

  const recordConsent = useCallback(async (consents) => {
    await api('POST', '/me/consents', { consents });
    return refreshUser();
  }, [refreshUser]);

  // Always "succeeds" so the UI never reveals whether an email is registered.
  const requestPasswordReset = useCallback((email) => api('POST', '/auth/forgot-password', { email: email.trim() }, { auth: false }), []);
  const resetPassword = useCallback((email, code, password) => api('POST', '/auth/reset-password', { email: email.trim(), code: code.trim(), password }, { auth: false }), []);

  // Other devices are signed out; this one gets new tokens.
  const changePassword = useCallback(async (current, password) => {
    await saveTokens(await api('POST', '/auth/change-password', { current, password }));
  }, []);

  const setTwoFactor = useCallback(async (enabled, password) => {
    await api('PUT', '/auth/two-factor', { enabled, password });
    return refreshUser();
  }, [refreshUser]);

  const signOut = useCallback(async () => {
    await api('POST', '/auth/sign-out').catch(() => {});
    await clear();
  }, [clear]);

  const deleteAccount = useCallback(async (password) => {
    await api('DELETE', '/me', { password });
    await clear();
  }, [clear]);

  const updateProfile = useCallback(async (patch) => {
    const { user: me } = await api('PATCH', '/me', patch);
    setUser(me);
    return me;
  }, []);

  const value = useMemo(
    () => ({
      ready, user, account, pending2FA, refreshUser,
      signUp, signIn, verifyTwoFactor, signInWithSetupCode, verifyEmail, resendEmailCode, recordConsent, requestPasswordReset, resetPassword,
      changePassword, setTwoFactor, signOut, deleteAccount, updateProfile,
    }),
    [ready, user, account, pending2FA, refreshUser, signUp, signIn, verifyTwoFactor, signInWithSetupCode, verifyEmail, resendEmailCode, recordConsent,
      requestPasswordReset, resetPassword, changePassword, setTwoFactor, signOut, deleteAccount, updateProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
