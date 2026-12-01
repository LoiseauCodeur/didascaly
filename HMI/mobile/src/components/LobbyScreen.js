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
import { DEFAULT_PLAY_SLUG, DEFAULT_ROOM_ID } from '../config';
import { COLORS } from '../theme';

export function LobbyScreen({
  host,
  roomId,
  playerName,
  selectedPlaySlug,
  playCatalog,
  activeRooms,
  apiHealth,
  iaHealth,
  isConnecting,
  connectionError,
  onSelectPlaySlug,
  onRefreshLobby,
  onJoin,
}) {
  const [nameInput, setNameInput] = useState(playerName || '');
  const [roomInput, setRoomInput] = useState(roomId || DEFAULT_ROOM_ID);
  const [hostInput, setHostInput] = useState(host || 'localhost');
  const [playQuery, setPlayQuery] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);

  const filteredPlays = (playCatalog || []).filter((play) => {
    const q = playQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      (play.title || '').toLowerCase().includes(q) ||
      (play.author || '').toLowerCase().includes(q)
    );
  });

  const handleSubmit = (overrideRoomId, overridePlaySlug) => {
    onJoin({
      targetHost: hostInput,
      targetRoomId: overrideRoomId || roomInput,
      targetPlayerName: nameInput,
      targetPlaySlug: overridePlaySlug || selectedPlaySlug || DEFAULT_PLAY_SLUG,
    });
  };

  const apiLabel = !apiHealth.checked
    ? 'Vérification...'
    : apiHealth.online
      ? `API .NET en ligne (${playCatalog?.length || 0} pièces)`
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

          {/* Salons actifs en direct */}
          {activeRooms && activeRooms.length > 0 && (
            <View style={styles.sectionBlock}>
              <Text style={styles.label}>Salons ouverts en direct</Text>
              <View style={styles.activeRoomsList}>
                {activeRooms.map((room) => (
                  <TouchableOpacity
                    key={room.roomId}
                    style={styles.activeRoomCard}
                    onPress={() => handleSubmit(room.roomId, room.playSlug)}
                  >
                    <View style={styles.activeRoomInfo}>
                      <Text style={styles.activeRoomName}>{room.roomId}</Text>
                      <Text style={styles.activeRoomPlay}>
                        {room.playTitle} • Ligne {room.currentLineIndex + 1}/{room.totalLines}
                      </Text>
                    </View>
                    <View style={styles.joinPill}>
                      <Text style={styles.joinPillText}>
                        👥 {room.connectedCount} · Rejoindre
                      </Text>
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}

          <View style={styles.fieldRow}>
            <View style={styles.fieldHalf}>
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

            <View style={styles.fieldHalf}>
              <Text style={styles.label}>Code du salon</Text>
              <TextInput
                style={styles.input}
                placeholder={DEFAULT_ROOM_ID}
                placeholderTextColor={COLORS.textMuted}
                value={roomInput}
                onChangeText={setRoomInput}
                autoCapitalize="characters"
              />
            </View>
          </View>

          {/* Catalogue des pièces */}
          {playCatalog && playCatalog.length > 0 && (
            <View style={styles.sectionBlock}>
              <View style={styles.catalogHeader}>
                <Text style={styles.label}>
                  Répertoire ({filteredPlays.length} pièce{filteredPlays.length > 1 ? 's' : ''})
                </Text>
                {playCatalog.length > 4 && (
                  <TextInput
                    style={styles.searchInput}
                    placeholder="Filtrer auteur / titre..."
                    placeholderTextColor={COLORS.textMuted}
                    value={playQuery}
                    onChangeText={setPlayQuery}
                  />
                )}
              </View>

              <ScrollView style={styles.catalogList} nestedScrollEnabled>
                {filteredPlays.map((play) => {
                  const isSelected = play.slug === selectedPlaySlug;
                  return (
                    <TouchableOpacity
                      key={play.slug}
                      style={[styles.playItem, isSelected && styles.playItemSelected]}
                      onPress={() => onSelectPlaySlug(play.slug)}
                    >
                      <View style={styles.playItemTop}>
                        <Text style={[styles.playItemTitle, isSelected && styles.playItemTitleSelected]}>
                          {play.title}
                        </Text>
                        <Text style={styles.playItemYear}>{play.year || ''}</Text>
                      </View>
                      <Text style={styles.playItemMeta}>
                        {play.author} • {play.characterCount} rôles • {play.lineCount} répliques
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          )}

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
                  onPress={() => onRefreshLobby(hostInput)}
                >
                  <Text style={styles.presetButtonText}>Actualiser</Text>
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
            onPress={() => handleSubmit()}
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
    maxWidth: 580,
    backgroundColor: COLORS.surface,
    borderRadius: 20,
    padding: 24,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  brandHeader: {
    alignItems: 'center',
    marginBottom: 16,
  },
  maskIcon: {
    fontSize: 40,
    marginBottom: 6,
  },
  brandTitle: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: 3,
    color: COLORS.gold,
  },
  brandSubtitle: {
    fontSize: 13,
    color: COLORS.textMuted,
    textAlign: 'center',
    marginTop: 5,
  },
  statusRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 18,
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
  sectionBlock: {
    marginBottom: 16,
  },
  activeRoomsList: {
    gap: 8,
  },
  activeRoomCard: {
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.gold,
    borderRadius: 12,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  activeRoomInfo: {
    flex: 1,
  },
  activeRoomName: {
    color: COLORS.gold,
    fontWeight: '800',
    fontSize: 14,
  },
  activeRoomPlay: {
    color: COLORS.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  joinPill: {
    backgroundColor: COLORS.crimson,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  joinPillText: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '700',
  },
  fieldRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 16,
  },
  fieldHalf: {
    flex: 1,
    minWidth: 200,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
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
    paddingVertical: 11,
    fontSize: 15,
    color: COLORS.text,
  },
  catalogHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 6,
  },
  searchInput: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 13,
    color: COLORS.text,
    minWidth: 160,
  },
  catalogList: {
    maxHeight: 220,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
    padding: 8,
  },
  playItem: {
    padding: 11,
    borderRadius: 10,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: 'transparent',
    backgroundColor: COLORS.surface,
  },
  playItemSelected: {
    borderColor: COLORS.gold,
    backgroundColor: COLORS.goldSoft,
  },
  playItemTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  playItemTitle: {
    color: COLORS.text,
    fontWeight: '700',
    fontSize: 15,
    flex: 1,
  },
  playItemTitleSelected: {
    color: COLORS.gold,
  },
  playItemYear: {
    color: COLORS.textMuted,
    fontSize: 12,
    fontWeight: '600',
  },
  playItemMeta: {
    color: COLORS.textMuted,
    fontSize: 12,
    marginTop: 3,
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
    paddingVertical: 11,
  },
  presetButtonText: {
    color: COLORS.gold,
    fontWeight: '700',
    fontSize: 13,
  },
  advancedToggle: {
    marginTop: 2,
    marginBottom: 10,
  },
  advancedToggleText: {
    color: COLORS.textMuted,
    fontSize: 13,
  },
  advancedBox: {
    backgroundColor: COLORS.surfaceElevated,
    padding: 12,
    borderRadius: 12,
    marginBottom: 14,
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
    marginBottom: 14,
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
