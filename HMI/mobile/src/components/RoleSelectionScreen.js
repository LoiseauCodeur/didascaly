import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { COLORS } from '../theme';

export function RoleSelectionScreen({
  roomId,
  playData,
  takenRoles,
  roleOwners,
  connectedCount,
  roleError,
  onChooseRole,
  onEnterSpectator,
  onLeaveRoom,
}) {
  const metadata = playData?.metadata || {};
  const characters = playData?.characters || [];

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <View style={styles.headerTopRow}>
          <View style={styles.roomChip}>
            <Text style={styles.roomChipText}>SALON {roomId}</Text>
          </View>
          <View style={styles.roomChip}>
            <Text style={styles.roomChipText}>
              👥 {connectedCount || 1} connecté{(connectedCount || 1) > 1 ? 's' : ''}
            </Text>
          </View>
          <TouchableOpacity style={styles.leaveButton} onPress={onLeaveRoom}>
            <Text style={styles.leaveButtonText}>Quitter</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.playTitle}>{metadata.title || 'Pièce en cours'}</Text>
        <Text style={styles.playMeta}>
          {metadata.author ? `${metadata.author}` : ''}
          {metadata.year ? ` (${metadata.year})` : ''}
        </Text>
        <Text style={styles.sectionHint}>
          Sélectionnez votre personnage. Les rôles libres seront lus automatiquement par le Bot.
        </Text>
      </View>

      {roleError && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>⚠️ {roleError}</Text>
        </View>
      )}

      <ScrollView contentContainerStyle={styles.listContent}>
        <View style={styles.grid}>
          {characters.map((char) => {
            const isTaken = takenRoles.includes(char.name);
            const owner = roleOwners?.[char.name];

            return (
              <TouchableOpacity
                key={char.name}
                style={[styles.roleCard, isTaken && styles.roleCardTaken]}
                disabled={isTaken}
                onPress={() => onChooseRole(char.name)}
              >
                <View style={styles.roleHeaderRow}>
                  <Text style={[styles.roleName, isTaken && styles.roleNameTaken]}>
                    {char.name}
                  </Text>
                  <View style={[styles.statusPill, isTaken ? styles.pillTaken : styles.pillFree]}>
                    <Text style={[styles.statusPillText, isTaken ? styles.textTaken : styles.textFree]}>
                      {isTaken ? (owner ? `Pris par ${owner}` : 'Déjà pris') : 'Disponible'}
                    </Text>
                  </View>
                </View>

                {!!char.description && (
                  <Text style={styles.roleDescription}>{char.description}</Text>
                )}
              </TouchableOpacity>
            );
          })}
        </View>

        <TouchableOpacity style={styles.spectatorButton} onPress={onEnterSpectator}>
          <Text style={styles.spectatorButtonText}>
            👀 Entrer en spectateur (tous les rôles non pris lus par le Bot)
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bg,
    paddingTop: 48,
  },
  header: {
    paddingHorizontal: 20,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  roomChip: {
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  roomChipText: {
    color: COLORS.gold,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  leaveButton: {
    marginLeft: 'auto',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  leaveButtonText: {
    color: COLORS.textMuted,
    fontSize: 13,
    fontWeight: '600',
  },
  playTitle: {
    fontSize: 26,
    fontWeight: '800',
    color: COLORS.text,
  },
  playMeta: {
    fontSize: 14,
    color: COLORS.gold,
    marginTop: 4,
  },
  sectionHint: {
    fontSize: 13,
    color: COLORS.textMuted,
    marginTop: 8,
    lineHeight: 19,
  },
  errorBanner: {
    backgroundColor: COLORS.crimsonSoft,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.crimson,
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  errorText: {
    color: '#FF9EAA',
    fontSize: 13,
  },
  listContent: {
    padding: 20,
    paddingBottom: 40,
    alignItems: 'center',
  },
  grid: {
    width: '100%',
    maxWidth: 680,
    gap: 12,
  },
  roleCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  roleCardTaken: {
    opacity: 0.55,
    backgroundColor: '#16141C',
  },
  roleHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  roleName: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.text,
    flexShrink: 1,
  },
  roleNameTaken: {
    color: COLORS.textMuted,
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  pillFree: {
    backgroundColor: COLORS.successSoft,
  },
  pillTaken: {
    backgroundColor: COLORS.surfaceElevated,
  },
  statusPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  textFree: {
    color: COLORS.success,
  },
  textTaken: {
    color: COLORS.textMuted,
  },
  roleDescription: {
    color: COLORS.textMuted,
    fontSize: 14,
    marginTop: 6,
    fontStyle: 'italic',
  },
  spectatorButton: {
    width: '100%',
    maxWidth: 680,
    marginTop: 20,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.gold,
    borderRadius: 14,
    padding: 15,
    alignItems: 'center',
  },
  spectatorButtonText: {
    color: COLORS.gold,
    fontWeight: '700',
    fontSize: 14,
    textAlign: 'center',
  },
});
