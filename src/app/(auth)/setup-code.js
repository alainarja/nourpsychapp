// First sign-in for therapists and organizations added by the Shift & Thrive team:
// the one-time setup code they were sent lets them choose a password.
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Header, Input, Screen, styles } from '../../components/ui';
import { homeFor, useAuth } from '../../context/AuthContext';
import { useI18n } from '../../i18n';
import { colors } from '../../theme';
import { passwordOk } from '../../utils/password';

export default function SetupCode() {
  const params = useLocalSearchParams();
  const { signInWithSetupCode } = useAuth();
  const { t } = useI18n();
  const [email, setEmail] = useState(typeof params.email === 'string' ? params.email : '');
  const [code, setCode] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError('');
    if (!email.trim() || !code.trim()) return setError(t('setup.missing'));
    if (pw !== pw2) return setError(t('forgot.mismatch'));
    if (!passwordOk(pw)) return setError(t('signUp.err.password'));
    setBusy(true);
    try {
      const user = await signInWithSetupCode(email, code, pw);
      router.replace(homeFor(user));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Header title="" back />
      <View style={{ alignItems: 'center', marginBottom: 20 }}>
        <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={params.role === 'org' ? 'business-outline' : 'key-outline'} size={34} color={colors.primary} />
        </View>
        <Text style={[styles.h2, { marginTop: 16, textAlign: 'center' }]}>{t('setup.title')}</Text>
        <Text style={[styles.muted, { textAlign: 'center', marginTop: 6 }]}>{t(params.role === 'org' ? 'setup.orgSubtitle' : 'setup.subtitle')}</Text>
      </View>
      <Input icon="mail-outline" placeholder={t('signIn.email')} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
      <Input icon="key-outline" placeholder={t('setup.code')} value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} />
      <Input icon="lock-closed-outline" placeholder={t('setup.newPassword')} value={pw} onChangeText={setPw} secure />
      <Input icon="lock-closed-outline" placeholder={t('forgot.confirm')} value={pw2} onChangeText={setPw2} secure onSubmitEditing={submit} />
      <Text style={[styles.muted, { fontSize: 12, marginBottom: 12 }]}>{t('signUp.err.password')}</Text>
      {!!error && <Text style={{ color: colors.danger, marginBottom: 10 }}>{error}</Text>}
      <Button title={t('setup.submit')} onPress={submit} loading={busy} />
      <Text style={[styles.muted, { textAlign: 'center', marginTop: 18 }]}>{t('setup.noCode')}</Text>
    </Screen>
  );
}
