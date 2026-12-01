import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { DEFAULT_ROOM_ID } from '../config';
import { COLORS } from '../theme';

export function LobbyScreen({
  host,
  roomId,
  playerName,
  apiHealth,
  iaHealth,
  isConnecting,
  connectionError,
  onRefreshHealth,
  onJoin,
}) {
  const [nameInput, setNameInput] = useState(playerName || '');
  const [roomInput, setRoomInput] = useState(roomId || DEFAULT_ROOM_ID);
  const [hostInput, setHostInput] = useState(host || 'localhost');
  const [showAdvanced, setShowAdvanced] = useState(false);

  const handleSubmit = () => {
    onJoin({
      targetHost: hostInput,
      targetRoomId: roomInput,
      targetPlayerName: nameInput,
    });
  };

  const apiLabel = !apiHealth.checked
    ? 'Vérification...'
    : apiHealth.online
      ? 'API .NET en ligne'
      : 'API hors-ligne';

  const iaLabel = !iaHealth.checked
    ? 'Vérification...'
    : iaHealth.online
      ? iaHealth.ttsReady
        ? 'IA XTTS-v2 & Whisper prête'
        : 'IA en chargement...'
      : 'IA hors-ligne (voix navigateur)';

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <View style={styles.brandHeader}>
            <Text style={styles.maskIcon}>🎭</Text>
            <Text style={styles.brandTitle}>DIDASCALY</Text>
            <Text style={styles.brandSubtitle}>
              Répétitions théâtrales synchronisées en direct
            </Text>
          </View>

          <View style={styles.statusRow}>
            <View style={[styles.badge, apiHealth.online ? styles.badgeOk : styles.badgeWarn]}>
              <Text style={[styles.badgeText, apiHealth.online ? styles.textOk : styles.textWarn]}>
                ● {apiLabel}
              </Text>
            </View>
            <View style={[styles.badge, iaHealth.ttsReady ? styles.badgeOk : styles.badgeMuted]}>
              <Text style={[styles.badgeText, iaHealth.ttsReady ? styles.textOk : styles.textMuted]}>
                ● {iaLabel}
              </Text>
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Votre nom de scène</Text>
            <TextInput
              style={styles.input}
              placeholder="Ex : Jean-Baptiste"
              placeholderTextColor={COLORS.textMuted}
              value={nameInput}
              onChangeText={setNameInput}
              autoCapitalize="words"
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Code du salon</Text>
            <View style={styles.roomInputRow}>
              <TextInput
                style={[styles.input, styles.roomInputFlex]}
                placeholder={DEFAULT_ROOM_ID}
                placeholderTextColor={COLORS.textMuted}
                value={roomInput}
                onChangeText={setRoomInput}
                autoCapitalize="characters"
              />
              <TouchableOpacity
                style={styles.presetButton}
                onPress={() => setRoomInput(DEFAULT_ROOM_ID)}
              >
                <Text style={styles.presetButtonText}>Molière</Text>
              </TouchableOpacity>
            </View>
          </View>

          <TouchableOpacity
            style={styles.advancedToggle}
            onPress={() => setShowAdvanced((prev) => !prev)}
          >
            <Text style={styles.advancedToggleText}>
              {showAdvanced ? '▾ Masquer la configuration serveur' : `▸ Serveur : ${hostInput}:5000`}
            </Text>
          </TouchableOpacity>

          {showAdvanced && (
            <View style={styles.advancedBox}>
              <Text style={styles.label}>Adresse IP / Hôte du serveur</Text>
              <View style={styles.roomInputRow}>
                <TextInput
                  style={[styles.input, styles.roomInputFlex]}
                  placeholder="localhost ou 192.168.1.18"
                  placeholderTextColor={COLORS.textMuted}
                  value={hostInput}
                  onChangeText={setHostInput}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                <TouchableOpacity
                  style={styles.presetButton}
                  onPress={() => onRefreshHealth(hostInput)}
                >
                  <Text style={styles.presetButtonText}>Tester</Text>
                </TouchableOpacity>
              </View>
              <Text style={styles.helperText}>
                API sur le port 5000 • Micro-service IA sur le port 8000
              </Text>
            </View>
          )}

          {connectionError && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>⚠️ {connectionError}</Text>
            </View>
          )}

          <TouchableOpacity
            style={[styles.primaryButton, isConnecting && styles.primaryButtonDisabled]}
            onPress={handleSubmit}
            disabled={isConnecting}
          >
            {isConnecting ? (
              <ActivityIndicator color={COLORS.text} />
            ) : (
              <Text style={styles.primaryButtonText}>Entrer en coulisses →</Text>
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 460,
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    padding: 24,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  brandHeader: {
    alignItems: 'center',
    marginBottom: 20,
  },
  maskIcon: {
    fontSize: 44,
    marginBottom: 8,
  },
  brandTitle: {
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: 3,
    color: COLORS.gold,
  },
  brandSubtitle: {
    fontSize: 14,
    color: COLORS.textMuted,
    textAlign: 'center',
    marginTop: 6,
  },
  statusRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 22,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  badgeOk: {
    backgroundColor: COLORS.successSoft,
  },
  badgeWarn: {
    backgroundColor: COLORS.warningSoft,
  },
  badgeMuted: {
    backgroundColor: COLORS.surfaceElevated,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  textOk: {
    color: COLORS.success,
  },
  textWarn: {
    color: COLORS.warning,
  },
  textMuted: {
    color: COLORS.textMuted,
  },
  fieldGroup: {
    marginBottom: 16,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textMuted,
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  input: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: COLORS.text,
  },
  roomInputRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  roomInputFlex: {
    flex: 1,
  },
  presetButton: {
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  presetButtonText: {
    color: COLORS.gold,
    fontWeight: '700',
    fontSize: 14,
  },
  advancedToggle: {
    marginTop: 4,
    marginBottom: 12,
  },
  advancedToggleText: {
    color: COLORS.textMuted,
    fontSize: 13,
  },
  advancedBox: {
    backgroundColor: COLORS.surfaceElevated,
    padding: 12,
    borderRadius: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  helperText: {
    color: COLORS.textMuted,
    fontSize: 12,
    marginTop: 6,
  },
  errorBox: {
    backgroundColor: COLORS.crimsonSoft,
    borderWidth: 1,
    borderColor: COLORS.crimson,
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
  },
  errorText: {
    color: '#FF9EAA',
    fontSize: 13,
    lineHeight: 18,
  },
  primaryButton: {
    backgroundColor: COLORS.crimson,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 4,
  },
  primaryButtonDisabled: {
    opacity: 0.65,
  },
  primaryButtonText: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
});
