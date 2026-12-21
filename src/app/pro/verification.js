import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Badge, Button, Card, Header, Input, Row, Screen, SectionTitle, styles } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { colors } from '../../theme';
import { api } from '../../api/hooks';
import { fileSizeLabel, MAX_FILE_MB, openFile, pickAndUpload } from '../../api/files';
import { notify } from '../../utils/alert';

const BASE_DOCS = [
  { type: 'license', label: 'Professional license', required: true },
  { type: 'degree', label: 'Degree certificate', required: true },
];
const PSYCHIATRIST_DOCS = [{ type: 'medical_council', label: 'Medical council registration', required: true }];

const STEPS = ['Account created', 'Documents uploaded', 'Under review', 'Verified'];

// Which step index is complete for each status.
function stepFor(status, hasDocs) {
  if (status === 'approved') return 3;
  if (status === 'pending') return 2;
  return hasDocs ? 1 : 0;
}

const STATUS_BADGE = {
  not_submitted: ['Not submitted', 'muted'],
  pending: ['Under review', 'primary'],
  approved: ['Verified', 'success'],
  rejected: ['Needs changes', 'danger'],
};

export default function Verification() {
  const { user, refreshUser, signOut } = useAuth();
  const [docs, setDocs] = useState(user?.verificationDocs ?? []);
  const [license, setLicense] = useState(user?.license ?? '');
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [uploading, setUploading] = useState(null); // document type being uploaded
  const waiting = !!user && user.role === 'pro' && !user.verified;

  // A therapist waiting for approval only has this screen: check for the decision now and then,
  // and open the full app as soon as they're approved.
  useEffect(() => {
    if (!waiting) return undefined;
    const t = setInterval(() => refreshUser().catch(() => {}), 20_000);
    return () => clearInterval(t);
  }, [waiting, refreshUser]);
  useEffect(() => {
    if (user?.role === 'pro' && user.verified && !router.canGoBack()) router.replace('/pro');
  }, [user]);

  if (!user) return null;

  const checkStatus = async () => {
    setChecking(true);
    try {
      const me = await refreshUser();
      if (me.verified) router.replace('/pro');
      else notify('Still under review', 'We’ll notify you as soon as the team has reviewed your documents.');
    } catch (e) {
      notify('Couldn’t check', e.message);
    } finally {
      setChecking(false);
    }
  };

  const status = user.verificationStatus ?? 'not_submitted';
  const locked = status === 'pending' || status === 'approved';
  const checklist = [...BASE_DOCS, ...(user.proType === 'psychiatrist' ? PSYCHIATRIST_DOCS : [])];
  const docFor = (type) => docs.find((d) => d.type === type);
  const missing = checklist.filter((c) => c.required && !docFor(c.type)?.fileId);
  const step = stepFor(status, docs.length > 0);
  const [badgeLabel, badgeTone] = STATUS_BADGE[status] ?? STATUS_BADGE.not_submitted;

  // Simulated file picker — real uploads need storage on the backend.
  const upload = async (type) => {
    setUploading(type);
    try {
      const file = await pickAndUpload('verification');
      if (file) setDocs((d) => [...d.filter((x) => x.type !== type), { type, name: file.name, fileId: file.id, size: file.size, uploadedAt: file.uploadedAt }]);
    } catch (e) {
      notify('Couldn’t upload the file', e.message);
    } finally {
      setUploading(null);
    }
  };
  const view = (doc) => openFile(doc.fileId).catch((e) => notify('Couldn’t open the file', e.message));
  const removeDoc = (type) => setDocs((d) => d.filter((x) => x.type !== type));

  const submit = async () => {
    if (!license.trim()) return notify('License number needed', 'Enter your license number before submitting.');
    setBusy(true);
    try {
      // The Shift & Thrive team is notified in the admin portal.
      await api('POST', '/pro/verification', { license: license.trim(), documents: docs.map(({ type, name, fileId }) => ({ type, name, ...(fileId ? { fileId } : {}) })) });
      await refreshUser();
      notify('Submitted for review', 'We usually review documents within 2 business days. You will get a notification when it is done.');
    } catch (e) {
      notify('Couldn’t submit', e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Header title="License verification" subtitle="Clients only see verified professionals." back={!waiting} />

      <Card style={{ marginBottom: 14 }}>
        <Row style={{ justifyContent: 'space-between', marginBottom: 14 }}>
          <Text style={styles.h3}>Status</Text>
          <Badge label={badgeLabel} tone={badgeTone} />
        </Row>
        {STEPS.map((label, i) => {
          const done = i <= step;
          return (
            <Row key={label} gap={12} style={{ alignItems: 'flex-start' }}>
              <View style={{ alignItems: 'center' }}>
                <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: done ? colors.primary : colors.tanSoft, alignItems: 'center', justifyContent: 'center' }}>
                  {done ? <Ionicons name="checkmark" size={14} color={colors.white} /> : <Text style={{ fontSize: 11, color: colors.muted }}>{i + 1}</Text>}
                </View>
                {i < STEPS.length - 1 && <View style={{ width: 2, height: 22, backgroundColor: i < step ? colors.primary : colors.border }} />}
              </View>
              <Text style={[styles.body, { color: done ? colors.text : colors.muted, fontWeight: i === step ? '700' : '400' }]}>{label}</Text>
            </Row>
          );
        })}
        {locked ? (
          <Text style={[styles.muted, { marginTop: 8 }]}>License number: {user.license || 'Not provided'}</Text>
        ) : (
          <View style={{ marginTop: 12 }}>
            <Input label="License number" placeholder="e.g. LB-PSY-12345" value={license} onChangeText={setLicense} autoCapitalize="characters" />
          </View>
        )}
      </Card>

      {status === 'rejected' && (
        <Card style={{ backgroundColor: colors.dangerSoft, borderColor: colors.dangerSoft, marginBottom: 14 }}>
          <Text style={[styles.h3, { color: colors.danger }]}>Why it wasn’t approved</Text>
          <Text style={[styles.body, { marginTop: 6 }]}>{user.verificationNote || 'No reason was given.'}</Text>
          <Text style={[styles.muted, { marginTop: 6 }]}>Update the documents below and resubmit.</Text>
        </Card>
      )}

      {status === 'approved' && (
        <Card style={{ backgroundColor: colors.successSoft, borderColor: colors.successSoft, marginBottom: 14 }}>
          <Row>
            <Ionicons name="shield-checkmark" size={20} color={colors.success} />
            <Text style={[styles.body, { flex: 1 }]}>You’re verified. Your profile shows a verified badge to clients.</Text>
          </Row>
        </Card>
      )}

      <SectionTitle>Documents</SectionTitle>
      <Card style={{ paddingVertical: 4 }}>
        {checklist.map((c, i) => {
          const doc = docFor(c.type);
          return (
            <Row key={c.type} gap={12} style={{ paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
              <Ionicons name={doc ? 'document-attach' : 'document-outline'} size={22} color={doc ? colors.success : colors.faint} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.body, { fontWeight: '600' }]}>{c.label}{c.required ? '' : ' (optional)'}</Text>
                {doc?.fileId ? (
                  <Pressable onPress={() => view(doc)} hitSlop={6}>
                    <Text style={[styles.muted, { color: colors.primary }]} numberOfLines={1}>{doc.name}{doc.size ? ` · ${fileSizeLabel(doc.size)}` : ''}</Text>
                  </Pressable>
                ) : (
                  <Text style={styles.muted} numberOfLines={1}>{doc ? `${doc.name} · upload the file again` : 'Not uploaded'}</Text>
                )}
              </View>
              {!locked && (doc ? (
                <Pressable onPress={() => removeDoc(c.type)} hitSlop={8}>
                  <Ionicons name="close-circle-outline" size={22} color={colors.danger} />
                </Pressable>
              ) : (
                <Button small variant="secondary" icon="cloud-upload-outline" title="Upload" loading={uploading === c.type} disabled={!!uploading} onPress={() => upload(c.type)} />
              ))}
            </Row>
          );
        })}
      </Card>
      <Text style={[styles.muted, { marginTop: 8 }]}>PDF or a photo (JPG, PNG), up to {MAX_FILE_MB} MB each. Only you and the Shift & Thrive team can see these files.</Text>

      {!locked && (
        <Button
          title={status === 'rejected' ? 'Resubmit for review' : 'Submit for review'}
          icon="send-outline"
          style={{ marginTop: 18 }}
          disabled={missing.length > 0}
          loading={busy}
          onPress={submit}
        />
      )}
      {!locked && missing.length > 0 && (
        <Text style={[styles.muted, { marginTop: 8, textAlign: 'center' }]}>Still needed: {missing.map((m) => m.label).join(', ')}</Text>
      )}
      {status === 'pending' && <Button variant="outline" title="Check status" icon="refresh-outline" style={{ marginTop: 18 }} loading={checking} onPress={checkStatus} />}
      {waiting && <Button variant="ghost" title="Sign out" style={{ marginTop: 10 }} onPress={async () => { await signOut(); router.replace('/welcome'); }} />}
    </Screen>
  );
}
