import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { SettingsSection, ToggleRow } from '../../components/settings';
import { Badge, Button, Card, Divider, Header, Input, Row, Screen, styles } from '../../components/ui';
import { api } from '../../api/hooks';
import { useAuth } from '../../context/AuthContext';
import { useI18n } from '../../i18n';
import { colors } from '../../theme';
import { confirm, notify } from '../../utils/alert';
import { passwordOk } from '../../utils/password';

export default function Security() {
  const { user, changePassword, setTwoFactor, updateProfile } = useAuth();
  const { t } = useI18n();
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [pwError, setPwError] = useState('');
  const [busy, setBusy] = useState(false);
  const [twoFa, setTwoFa] = useState(null); // null | 'on' | 'off' — asking for the password
  const [twoFaPw, setTwoFaPw] = useState('');
  const [twoFaError, setTwoFaError] = useState('');
  const [twoFaBusy, setTwoFaBusy] = useState(false);
  const prefs = user.notificationPrefs ?? {};

  const updatePassword = async () => {
    setPwError('');
    if (pw.next !== pw.confirm) return setPwError(t('forgot.mismatch'));
    if (!passwordOk(pw.next)) return setPwError(t('signUp.err.password'));
    setBusy(true);
    try {
      await changePassword(pw.current, pw.next);
      setPw({ current: '', next: '', confirm: '' });
      notify(t('security.updated'));
    } catch (e) {
      setPwError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const toggle2FA = (on) => {
    setTwoFa(on ? 'on' : 'off');
    setTwoFaPw('');
    setTwoFaError('');
  };

  const confirm2FA = async () => {
    setTwoFaBusy(true);
    setTwoFaError('');
    try {
      await setTwoFactor(twoFa === 'on', twoFaPw);
      if (twoFa === 'on') notify(t('security.2fa.enabled'));
      setTwoFa(null);
    } catch (e) {
      setTwoFaError(e.message);
    } finally {
      setTwoFaBusy(false);
    }
  };

  const signOutOthers = () =>
    confirm(t('security.signOutOthers'), 'Every other phone or browser signed in to your account will be signed out.', async () => {
      try {
        const r = await api('POST', '/auth/sign-out-others');
        notify(r.signedOut ? `Signed out ${r.signedOut} other device${r.signedOut === 1 ? '' : 's'}.` : 'No other devices were signed in.');
      } catch (e) {
        notify('Couldn’t sign out other devices', e.message);
      }
    }, t('common.signOut'));

  const device = Platform.select({ ios: 'iPhone', android: 'Android phone', default: 'Web browser' });

  return (
    <Screen>
      <Header title={t('settings.security')} back />

      <SettingsSection title={t('security.changePassword')}>
        <Card>
          <Input placeholder={t('security.current')} value={pw.current} onChangeText={(v) => setPw((p) => ({ ...p, current: v }))} secure />
          <Input placeholder={t('security.new')} value={pw.next} onChangeText={(v) => setPw((p) => ({ ...p, next: v }))} secure />
          <Input placeholder={t('security.confirm')} value={pw.confirm} onChangeText={(v) => setPw((p) => ({ ...p, confirm: v }))} secure />
          {!!pwError && <Text style={{ color: colors.danger, marginBottom: 10 }}>{pwError}</Text>}
          <Button title={t('security.update')} onPress={updatePassword} loading={busy} disabled={!pw.current || !pw.next} />
        </Card>
      </SettingsSection>

      <SettingsSection title={t('security.2fa')}>
        <Card>
          <ToggleRow title={t('security.2fa')} subtitle={t('security.2fa.sub')} value={twoFa ? twoFa === 'on' : !!user.twoFactor} onChange={toggle2FA} />
          {twoFa && (
            <View style={{ marginTop: 8 }}>
              <Divider />
              <Text style={[styles.body, { marginBottom: 10 }]}>
                {twoFa === 'on' ? 'Enter your password to turn on two-step verification. We’ll email you a code each time you sign in.' : 'Enter your password to turn off two-step verification.'}
              </Text>
              <Input placeholder={t('security.current')} value={twoFaPw} onChangeText={setTwoFaPw} secure onSubmitEditing={confirm2FA} />
              {!!twoFaError && <Text style={{ color: colors.danger, marginBottom: 10 }}>{twoFaError}</Text>}
              <Row>
                <Button small variant="outline" title={t('common.cancel')} style={{ flex: 1 }} onPress={() => setTwoFa(null)} />
                <Button small variant={twoFa === 'on' ? 'primary' : 'danger'} title={twoFa === 'on' ? t('security.2fa.enable') : 'Turn off'} style={{ flex: 1 }} onPress={confirm2FA} loading={twoFaBusy} disabled={!twoFaPw} />
              </Row>
            </View>
          )}
          {!twoFa && (
            <Badge label={user.twoFactor ? t('security.2fa.enabled') : t('security.2fa.disabled')} tone={user.twoFactor ? 'success' : 'muted'} />
          )}
          <Divider />
          <ToggleRow
            title={t('security.loginAlerts')}
            subtitle={t('security.loginAlerts.sub')}
            value={prefs.loginAlerts ?? true}
            onChange={(v) => updateProfile({ notificationPrefs: { ...prefs, loginAlerts: v } }).catch((e) => notify('Couldn’t save', e.message))}
          />
        </Card>
      </SettingsSection>

      <SettingsSection title={t('security.sessions')}>
        <Card>
          <Row gap={12}>
            <Ionicons name={Platform.OS === 'web' ? 'desktop-outline' : 'phone-portrait-outline'} size={22} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.body, { fontWeight: '600' }]}>{device}</Text>
              <Text style={styles.muted}>Active now</Text>
            </View>
            <Badge label={t('security.thisDevice')} tone="success" />
          </Row>
          <Button small variant="outline" title={t('security.signOutOthers')} style={{ marginTop: 14 }} onPress={signOutOthers} />
        </Card>
      </SettingsSection>
    </Screen>
  );
}
