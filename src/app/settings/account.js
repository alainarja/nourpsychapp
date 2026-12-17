import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { Avatar, Button, Card, Header, Input, Screen, styles } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useI18n } from '../../i18n';
import { colors } from '../../theme';
import { comingSoon, notify } from '../../utils/alert';

export default function Account() {
  const { user, updateProfile } = useAuth();
  const { t } = useI18n();
  const [name, setName] = useState(user.name ?? '');
  const [phone, setPhone] = useState(user.phone ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setError('');
    if (!name.trim()) return setError(t('signUp.err.name'));
    if (phone && !/^\+?[\d\s()-]{7,}$/.test(phone.trim())) return setError('Please enter a valid phone number.');
    setBusy(true);
    try {
      await updateProfile({ name: name.trim(), phone: phone.trim() });
      notify(t('settings.saved'));
      router.back();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Header title={t('settings.account')} back />
      <View style={{ alignItems: 'center', marginBottom: 16 }}>
        <Avatar name={name || user.name} size={80} />
        <Button small variant="ghost" title="Change photo" onPress={() => comingSoon('Profile photos')} />
      </View>
      <Card>
        <Input label={t('settings.name')} value={name} onChangeText={setName} autoCapitalize="words" />
        <Input label={t('settings.email')} value={user.email ?? ''} editable={false} style={{ opacity: 0.6 }} />
        <Text style={[styles.muted, { marginTop: -6, marginBottom: 12 }]}>{t('settings.emailNote')}</Text>
        <Input label={t('settings.phone')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="+961 70 000 000" />
        {!!error && <Text style={{ color: colors.danger, marginBottom: 10 }}>{error}</Text>}
        <Button title={t('common.save')} onPress={save} loading={busy} />
      </Card>
    </Screen>
  );
}
