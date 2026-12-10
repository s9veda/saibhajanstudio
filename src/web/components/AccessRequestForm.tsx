import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from '../i18n';
import { colors } from '../lib/theme';
import { submitFeedback } from '../lib/singers';

export function AccessRequestForm({ initialEmail = '' }: { initialEmail?: string }) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [center, setCenter] = useState('');
  const [email, setEmail] = useState(initialEmail);
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    const trimmedEmail = email.trim();
    if (name.trim().length < 2 || center.trim().length < 2) {
      setError(t('auth.accessNameCenterError'));
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError(t('auth.accessEmailError'));
      return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      const details = `Name: ${name.trim()}\nSai center: ${center.trim()}\nEmail to register: ${trimmedEmail}${notes.trim() ? `\nNotes: ${notes.trim()}` : ''}`;
      await submitFeedback({ feedback: details, email: trimmedEmail, context: 'Access request', category: 'question' });
      setSent(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('auth.accessSendError'));
    } finally {
      setIsSubmitting(false);
    }
  }

  if (sent) {
    return <Text style={styles.thanks}>{t('auth.accessSentThanks')}</Text>;
  }

  return (
    <View style={styles.box}>
      <TextInput accessibilityLabel={t('auth.yourName')} autoComplete="name" onChangeText={setName} placeholder={t('auth.yourName')} placeholderTextColor={colors.muted} style={styles.input} value={name} />
      <TextInput accessibilityLabel={t('auth.yourSaiCenter')} onChangeText={setCenter} placeholder={t('auth.yourSaiCenter')} placeholderTextColor={colors.muted} style={styles.input} value={center} />
      <TextInput
        accessibilityLabel={t('auth.emailToRegister')}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        onChangeText={setEmail}
        placeholder={t('auth.emailToRegister')}
        placeholderTextColor={colors.muted}
        style={styles.input}
        value={email}
      />
      <TextInput
        accessibilityLabel={t('auth.additionalNotes')}
        maxLength={500}
        multiline
        onChangeText={setNotes}
        placeholder={t('auth.notesPlaceholder')}
        placeholderTextColor={colors.muted}
        style={[styles.input, styles.multiline]}
        textAlignVertical="top"
        value={notes}
      />
      <Pressable accessibilityRole="button" disabled={isSubmitting} onPress={() => void send()} style={styles.button}>
        {isSubmitting ? <ActivityIndicator color={colors.white} /> : <Text style={styles.buttonLabel}>{t('auth.requestAccess')}</Text>}
      </Pressable>
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: 4 },
  input: { minHeight: 46, backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1, borderRadius: 8, color: colors.ink, fontSize: 14, paddingHorizontal: 12, marginBottom: 10 },
  multiline: { minHeight: 72, paddingTop: 10 },
  button: { minHeight: 46, backgroundColor: colors.forest, borderRadius: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  buttonLabel: { color: colors.white, fontSize: 14, fontWeight: '600' },
  thanks: { color: colors.ink, fontSize: 13, lineHeight: 19, textAlign: 'center', marginTop: 4 },
  error: { color: colors.error, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 10 },
});
