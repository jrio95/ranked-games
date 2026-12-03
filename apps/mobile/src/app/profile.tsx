import { ERROR_CODES, HandleSchema } from '@ranked/contracts';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { useAccount } from '@/lib/account';
import { ApiError, api } from '@/lib/api';
import { goBack } from '@/lib/navigation';
import { colors, radius, space, type } from '@/theme/tokens';

/** The public name shown in rankings. */
export default function ProfileScreen() {
  const { account, setPlayer } = useAccount();
  const current = account.status === 'ready' ? account.player.handle : '';
  const [handle, setHandle] = useState(current);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (account.status !== 'ready') {
    return (
      <Screen header>
        <AppText muted>
          {account.status === 'offline'
            ? 'Esta versión de la app no tiene servidor, así que no hay nombre que cambiar.'
            : 'Conectando con el servidor…'}
        </AppText>
      </Screen>
    );
  }

  const save = async () => {
    const parsed = HandleSchema.safeParse(handle);
    if (!parsed.success) {
      setError('Usa de 3 a 16 letras, números o guiones bajos, sin espacios.');
      return;
    }
    if (parsed.data === current) {
      goBack();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      setPlayer(await api.rename(account.token, parsed.data));
      goBack();
    } catch (failure) {
      setError(
        failure instanceof ApiError && failure.code === ERROR_CODES.handleTaken
          ? 'Ese nombre ya lo usa otra persona.'
          : 'No se pudo guardar. Comprueba la conexión y vuelve a intentarlo.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen header>
      <View style={styles.body}>
        <AppText muted>Así te verán los demás en los rankings.</AppText>
        <TextInput
          value={handle}
          onChangeText={(text) => {
            setHandle(text);
            setError(null);
          }}
          onSubmitEditing={() => void save()}
          accessibilityLabel="Tu nombre"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          autoFocus
          maxLength={16}
          returnKeyType="done"
          placeholder="Tu nombre"
          placeholderTextColor={colors.textMuted}
          selectionColor={colors.accent}
          style={styles.input}
        />
        <AppText
          variant="caption"
          color={error ? colors.warning : colors.textMuted}
          accessibilityLiveRegion="polite"
        >
          {error ?? 'De 3 a 16 letras, números o guiones bajos.'}
        </AppText>
        <Button
          label={saving ? 'Guardando…' : 'Guardar'}
          onPress={() => void save()}
          disabled={saving}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { gap: space.md, paddingTop: space.md },
  input: {
    ...type.heading,
    color: colors.text,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    minHeight: 52,
  },
});
