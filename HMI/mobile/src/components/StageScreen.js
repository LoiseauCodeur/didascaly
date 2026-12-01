import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { playBotDialogue } from '../services/ttsService';
import { startAudioRecording, stopAndTranscribeRecording } from '../services/sttService';
import { COLORS, SPECTATOR_ROLE } from '../theme';

export function StageScreen({
  roomId,
  playData,
  currentLineIndex,
  takenRoles,
  roleOwners,
  connectedCount,
  myCharacter,
  endpoints,
  iaHealth,
  onNextLine,
  onPreviousLine,
  onJumpToLine,
  onResetRoom,
  onChangeRole,
}) {
  const [botMuted, setBotMuted] = useState(false);
  const [botStatus, setBotStatus] = useState(null);
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [lastTranscript, setLastTranscript] = useState(null);
  const [sttError, setSttError] = useState(null);
  const [showSceneModal, setShowSceneModal] = useState(false);
  const [fontScale, setFontScale] = useState(1);

  const recordingRef = useRef(null);

  const script = playData?.script || [];
  const totalLines = script.length;
  const currentLine = script[currentLineIndex] || null;
  const previousLine = currentLineIndex > 0 ? script[currentLineIndex - 1] : null;
  const upcomingLine = currentLineIndex + 1 < totalLines ? script[currentLineIndex + 1] : null;

  const sceneHeaders = useMemo(() => {
    const items = [];
    for (let i = 0; i < script.length; i += 1) {
      if (script[i]?.type === 'header') {
        items.push({
          index: i,
          title: script[i].content || `Scène ${items.length + 1}`,
          didascaly: script[i].didascaly || '',
        });
      }
    }
    return items;
  }, [script]);

  const currentSceneIndex = useMemo(() => {
    let activeIdx = 0;
    for (const scene of sceneHeaders) {
      if (scene.index <= currentLineIndex) {
        activeIdx = scene.index;
      } else {
        break;
      }
    }
    return activeIdx;
  }, [sceneHeaders, currentLineIndex]);

  const isSpectator = myCharacter === SPECTATOR_ROLE;
  const isMyTurn =
    Boolean(currentLine) &&
    !isSpectator &&
    currentLine.type === 'dialogue' &&
    currentLine.character === myCharacter;

  const isHeader = Boolean(currentLine) && currentLine.type === 'header';
  const isDidascalyOnly =
    Boolean(currentLine) &&
    currentLine.type === 'dialogue' &&
    !currentLine.content &&
    Boolean(currentLine.didascaly);

  // Multiplayer guard: a character is played by the Bot only if no human reserved that role.
  const isRoleTakenByHuman =
    Boolean(currentLine?.character) && takenRoles.includes(currentLine.character);

  const isBotTurn =
    Boolean(currentLine) &&
    currentLine.type === 'dialogue' &&
    Boolean(currentLine.content) &&
    currentLine.character !== myCharacter &&
    !isRoleTakenByHuman;

  useEffect(() => {
    setLastTranscript(null);
    setSttError(null);
  }, [currentLineIndex]);

  useEffect(() => {
    if (!isBotTurn || !currentLine?.content) {
      setBotStatus(null);
      return;
    }

    if (botMuted) {
      setBotStatus({ active: false, engine: 'muted', awaitingManual: true });
      return;
    }

    const abortController = new AbortController();
    const expectedIndex = currentLineIndex;
    let active = true;

    setBotStatus({ active: true, engine: iaHealth.ttsReady ? 'xtts' : 'web-speech', awaitingManual: false });

    playBotDialogue({
      text: currentLine.content,
      ttsBaseUrl: endpoints.ttsUrl,
      iaReady: iaHealth.ttsReady,
      signal: abortController.signal,
      onEngineSelected: (engine) => {
        if (active) {
          setBotStatus({ active: true, engine, awaitingManual: false });
        }
      },
    }).then((result) => {
      if (!active || abortController.signal.aborted) return;

      if (result.completed) {
        setBotStatus(null);
        onNextLine(expectedIndex);
      } else {
        setBotStatus({ active: false, engine: result.engine, awaitingManual: true });
      }
    });

    return () => {
      active = false;
      abortController.abort();
    };
  }, [
    currentLineIndex,
    isBotTurn,
    botMuted,
    currentLine?.content,
    endpoints.ttsUrl,
    iaHealth.ttsReady,
    onNextLine,
  ]);

  const handleStartRecording = async () => {
    setSttError(null);
    setLastTranscript(null);
    try {
      const recording = await startAudioRecording();
      recordingRef.current = recording;
      setIsRecording(true);
    } catch (err) {
      setSttError(err?.message || "Impossible de démarrer le micro.");
    }
  };

  const handleStopRecording = async () => {
    if (!recordingRef.current) return;

    const activeRecording = recordingRef.current;
    recordingRef.current = null;
    setIsRecording(false);
    setIsTranscribing(true);

    try {
      const result = await stopAndTranscribeRecording({
        recording: activeRecording,
        sttUrl: endpoints.sttUrl,
        expectedText: currentLine?.content || '',
      });

      const spokenText = result?.text?.trim() || '';
      setLastTranscript(spokenText || '(Aucun mot détecté)');

      if (spokenText.length > 0) {
        await onNextLine(currentLineIndex);
      }
    } catch (err) {
      setSttError(
        err?.message || "Micro-service Whisper indisponible — utilisez le bouton Suivant."
      );
    } finally {
      setIsTranscribing(false);
    }
  };

  const progressPercent = totalLines > 0
    ? Math.min(100, Math.round((Math.min(currentLineIndex, totalLines) / totalLines) * 100))
    : 0;

  if (!currentLine) {
    return (
      <View style={styles.root}>
        <View style={styles.endContainer}>
          <Text style={styles.endEmoji}>🎭</Text>
          <Text style={styles.endTitle}>Fin de la pièce !</Text>
          <Text style={styles.endSubtitle}>
            Bravo à toute la troupe pour cette répétition de {playData?.metadata?.title}.
          </Text>

          <View style={styles.endActions}>
            <TouchableOpacity style={styles.primaryButton} onPress={onResetRoom}>
              <Text style={styles.primaryButtonText}>🔄 Rejouer depuis le début</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.secondaryButton} onPress={onChangeRole}>
              <Text style={styles.secondaryButtonText}>🎭 Changer de rôle / pièce</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  }

  const currentOwnerName = currentLine.character ? roleOwners?.[currentLine.character] : null;
  const botEngineLabel =
    botStatus?.engine === 'xtts'
      ? 'XTTS-v2'
      : botStatus?.engine === 'web-speech'
        ? 'Voix navigateur'
        : botStatus?.engine === 'muted'
          ? 'Muet'
          : 'Hors-ligne';

  const dialogueFontSize = Math.round(18 * fontScale);
  const dialogueLineHeight = Math.round(29 * fontScale);

  return (
    <View style={styles.root}>
      {/* Barre supérieure */}
      <View style={styles.topBar}>
        <View style={styles.topBarLeft}>
          <Text style={styles.playTitleSmall} numberOfLines={1}>
            {playData?.metadata?.title}
          </Text>
          <View style={styles.metaRow}>
            <Text style={styles.roleTag}>
              {isSpectator ? '👀 Spectateur' : `🎭 ${myCharacter}`}
            </Text>
            <Text style={styles.metaDivider}>•</Text>
            <Text style={styles.roomMeta}>
              {roomId} ({connectedCount || 1} 👥)
            </Text>
          </View>
        </View>

        <View style={styles.topBarActions}>
          {sceneHeaders.length > 1 && (
            <TouchableOpacity
              style={styles.smallOutlineButton}
              onPress={() => setShowSceneModal(true)}
            >
              <Text style={styles.smallOutlineText}>📖 Scènes</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={styles.iconButton}
            onPress={() => setFontScale((prev) => (prev >= 1.3 ? 0.85 : Number((prev + 0.15).toFixed(2))))}
          >
            <Text style={styles.iconButtonText}>Aa</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.iconButton, botMuted && styles.iconButtonMuted]}
            onPress={() => setBotMuted((prev) => !prev)}
          >
            <Text style={styles.iconButtonText}>{botMuted ? '🔇' : '🔊'}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.smallOutlineButton} onPress={onChangeRole}>
            <Text style={styles.smallOutlineText}>Rôles</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Barre de progression */}
      <View style={styles.progressContainer}>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${progressPercent}%` }]} />
        </View>
        <Text style={styles.progressText}>
          Réplique {currentLineIndex + 1} / {totalLines} ({progressPercent}%)
        </Text>
      </View>

      {/* Zone du script */}
      <ScrollView contentContainerStyle={styles.stageScroll}>
        <View style={styles.stageColumn}>
          {previousLine && (
            <View style={styles.contextCard}>
              <Text style={styles.contextLabel}>
                PRÉCÉDEMMENT{previousLine.character ? ` — ${previousLine.character}` : ''}
              </Text>
              <Text style={styles.contextText} numberOfLines={2}>
                {previousLine.content || previousLine.didascaly}
              </Text>
            </View>
          )}

          {isHeader ? (
            <View style={styles.headerCard}>
              <Text style={styles.headerBadge}>NOUVELLE SCÈNE</Text>
              <Text style={styles.headerTitle}>{currentLine.content}</Text>
              {!!currentLine.didascaly && (
                <Text style={styles.headerDidascaly}>({currentLine.didascaly})</Text>
              )}
            </View>
          ) : (
            <View style={[styles.scriptCard, isMyTurn && styles.scriptCardMyTurn]}>
              <View style={styles.speakerRow}>
                <Text style={styles.characterHeading}>{currentLine.character}</Text>
                {isMyTurn ? (
                  <View style={styles.turnPillMine}>
                    <Text style={styles.turnPillMineText}>À VOUS</Text>
                  </View>
                ) : isBotTurn ? (
                  <View style={styles.turnPillBot}>
                    <Text style={styles.turnPillBotText}>🤖 BOT</Text>
                  </View>
                ) : (
                  <View style={styles.turnPillOther}>
                    <Text style={styles.turnPillOtherText}>
                      {currentOwnerName || 'Comédien'}
                    </Text>
                  </View>
                )}
              </View>

              {!!currentLine.didascaly && (
                <Text style={styles.didascalyText}>({currentLine.didascaly})</Text>
              )}

              {!!currentLine.content && (
                <Text
                  style={[
                    styles.dialogueText,
                    { fontSize: dialogueFontSize, lineHeight: dialogueLineHeight },
                  ]}
                >
                  {currentLine.content}
                </Text>
              )}
            </View>
          )}

          {upcomingLine && (
            <View style={styles.cueCard}>
              <Text style={styles.cueLabel}>
                ENSUITE{upcomingLine.character ? ` — ${upcomingLine.character}` : ''}
                {upcomingLine.character === myCharacter ? ' (PRÉPAREZ-VOUS !)' : ''}
              </Text>
              <Text style={styles.cueText} numberOfLines={2}>
                {upcomingLine.content || upcomingLine.didascaly}
              </Text>
            </View>
          )}
        </View>
      </ScrollView>

      {/* Console de contrôle */}
      <View style={styles.footer}>
        <View style={styles.footerInner}>
          {isMyTurn ? (
            <View style={styles.myTurnDeck}>
              {iaHealth.sttReady && (
                <TouchableOpacity
                  style={[styles.recordButton, isRecording && styles.recordButtonActive]}
                  onPressIn={handleStartRecording}
                  onPressOut={handleStopRecording}
                  disabled={isTranscribing}
                >
                  {isTranscribing ? (
                    <View style={styles.inlineLoading}>
                      <ActivityIndicator color={COLORS.text} size="small" />
                      <Text style={styles.recordButtonText}>Analyse Whisper...</Text>
                    </View>
                  ) : (
                    <Text style={styles.recordButtonText}>
                      {isRecording ? '🎙️ Parlez... (relâchez pour valider)' : '🎙️ Maintenir pour dire la réplique'}
                    </Text>
                  )}
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={[
                  styles.nextButton,
                  iaHealth.sttReady && styles.nextButtonSecondary,
                ]}
                onPress={() => onNextLine(currentLineIndex)}
              >
                <Text style={styles.nextButtonText}>J'ai fini ! (Suivant ➡️)</Text>
              </TouchableOpacity>

              {!!lastTranscript && (
                <Text style={styles.transcriptHint}>Entendu : « {lastTranscript} »</Text>
              )}
              {!!sttError && <Text style={styles.sttErrorText}>⚠️ {sttError}</Text>}
            </View>
          ) : isHeader || isDidascalyOnly ? (
            <TouchableOpacity
              style={styles.nextButton}
              onPress={() => onNextLine(currentLineIndex)}
            >
              <Text style={styles.nextButtonText}>Continuer ➡️</Text>
            </TouchableOpacity>
          ) : isBotTurn ? (
            <View style={styles.botDeck}>
              <View style={styles.botStatusRow}>
                {botStatus?.active && <ActivityIndicator size="small" color={COLORS.gold} />}
                <Text style={styles.botStatusText}>
                  {botStatus?.active
                    ? `🤖 ${currentLine.character} parle (${botEngineLabel})...`
                    : `🤖 ${currentLine.character} en attente (${botEngineLabel})`}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.skipBotButton}
                onPress={() => onNextLine(currentLineIndex)}
              >
                <Text style={styles.skipBotButtonText}>Passer la réplique ➡️</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <Text style={styles.waitingText}>
              ⏳ C'est au tour de {currentLine.character}
              {currentOwnerName ? ` (${currentOwnerName})` : ''}...
            </Text>
          )}

          <View style={styles.utilityRow}>
            <TouchableOpacity
              style={[styles.utilityButton, currentLineIndex === 0 && styles.utilityDisabled]}
              disabled={currentLineIndex === 0}
              onPress={onPreviousLine}
            >
              <Text style={styles.utilityText}>⬅️ Précédent</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.utilityButton} onPress={onResetRoom}>
              <Text style={styles.utilityText}>🔄 Recommencer</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* Modale de navigation directe par Acte / Scène */}
      <Modal
        visible={showSceneModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowSceneModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>📖 Aller à une scène ({sceneHeaders.length})</Text>
              <TouchableOpacity onPress={() => setShowSceneModal(false)}>
                <Text style={styles.modalClose}>✕</Text>
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.modalList}>
              {sceneHeaders.map((scene) => {
                const isCurrent = scene.index === currentSceneIndex;
                return (
                  <TouchableOpacity
                    key={`${scene.index}-${scene.title}`}
                    style={[styles.sceneItem, isCurrent && styles.sceneItemActive]}
                    onPress={() => {
                      setShowSceneModal(false);
                      onJumpToLine(scene.index);
                    }}
                  >
                    <View style={styles.sceneItemTop}>
                      <Text style={[styles.sceneItemTitle, isCurrent && styles.sceneItemTitleActive]}>
                        {scene.title}
                      </Text>
                      <Text style={styles.sceneItemLine}>#{scene.index + 1}</Text>
                    </View>
                    {!!scene.didascaly && (
                      <Text style={styles.sceneItemMeta} numberOfLines={1}>
                        {scene.didascaly}
                      </Text>
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bg,
    paddingTop: 44,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  topBarLeft: {
    flex: 1,
    marginRight: 10,
  },
  playTitleSmall: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.text,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
    gap: 6,
  },
  roleTag: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.gold,
  },
  metaDivider: {
    color: COLORS.textMuted,
  },
  roomMeta: {
    fontSize: 12,
    color: COLORS.textMuted,
  },
  topBarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  iconButton: {
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  iconButtonMuted: {
    borderColor: COLORS.crimson,
    backgroundColor: COLORS.crimsonSoft,
  },
  iconButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.text,
  },
  smallOutlineButton: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  smallOutlineText: {
    color: COLORS.text,
    fontSize: 12,
    fontWeight: '600',
  },
  progressContainer: {
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 6,
  },
  progressTrack: {
    height: 5,
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: COLORS.gold,
    borderRadius: 999,
  },
  progressText: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 5,
    textAlign: 'right',
  },
  stageScroll: {
    flexGrow: 1,
    padding: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageColumn: {
    width: '100%',
    maxWidth: 720,
    gap: 14,
  },
  contextCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    padding: 12,
    opacity: 0.65,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  contextLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textMuted,
    marginBottom: 4,
    letterSpacing: 0.6,
  },
  contextText: {
    fontSize: 13,
    color: COLORS.textMuted,
    lineHeight: 19,
  },
  headerCard: {
    backgroundColor: COLORS.surfaceElevated,
    borderRadius: 18,
    padding: 26,
    borderWidth: 1,
    borderColor: COLORS.gold,
    alignItems: 'center',
  },
  headerBadge: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.gold,
    letterSpacing: 2,
    marginBottom: 10,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: COLORS.text,
    textAlign: 'center',
  },
  headerDidascaly: {
    fontSize: 15,
    fontStyle: 'italic',
    color: COLORS.textMuted,
    textAlign: 'center',
    marginTop: 12,
    lineHeight: 22,
  },
  scriptCard: {
    backgroundColor: COLORS.parchment,
    borderRadius: 18,
    padding: 22,
    borderWidth: 2,
    borderColor: COLORS.parchmentBorder,
  },
  scriptCardMyTurn: {
    borderColor: COLORS.crimson,
  },
  speakerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    gap: 10,
  },
  characterHeading: {
    fontSize: 21,
    fontWeight: '900',
    color: COLORS.ink,
    letterSpacing: 0.8,
  },
  turnPillMine: {
    backgroundColor: COLORS.crimson,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  turnPillMineText: {
    color: COLORS.text,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  turnPillBot: {
    backgroundColor: '#2B253A',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  turnPillBotText: {
    color: COLORS.gold,
    fontSize: 11,
    fontWeight: '700',
  },
  turnPillOther: {
    backgroundColor: '#E8DFCE',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  turnPillOtherText: {
    color: COLORS.inkMuted,
    fontSize: 11,
    fontWeight: '700',
  },
  didascalyText: {
    fontSize: 15,
    fontStyle: 'italic',
    color: COLORS.inkMuted,
    marginBottom: 12,
    lineHeight: 22,
  },
  dialogueText: {
    color: COLORS.ink,
  },
  cueCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderStyle: 'dashed',
  },
  cueLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.gold,
    marginBottom: 4,
    letterSpacing: 0.6,
  },
  cueText: {
    fontSize: 13,
    color: COLORS.textMuted,
    lineHeight: 19,
  },
  footer: {
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 26,
    alignItems: 'center',
  },
  footerInner: {
    width: '100%',
    maxWidth: 720,
    gap: 10,
  },
  myTurnDeck: {
    gap: 10,
  },
  recordButton: {
    backgroundColor: COLORS.crimson,
    paddingVertical: 15,
    paddingHorizontal: 18,
    borderRadius: 14,
    alignItems: 'center',
  },
  recordButtonActive: {
    backgroundColor: COLORS.crimsonDark,
    transform: [{ scale: 0.98 }],
  },
  recordButtonText: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '800',
  },
  inlineLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  nextButton: {
    backgroundColor: COLORS.success,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
  },
  nextButtonSecondary: {
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.success,
  },
  nextButtonText: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '700',
  },
  transcriptHint: {
    color: COLORS.gold,
    fontSize: 12,
    textAlign: 'center',
  },
  sttErrorText: {
    color: '#FF9EAA',
    fontSize: 12,
    textAlign: 'center',
  },
  botDeck: {
    alignItems: 'center',
    gap: 10,
  },
  botStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  botStatusText: {
    color: COLORS.gold,
    fontSize: 15,
    fontWeight: '600',
  },
  skipBotButton: {
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 12,
  },
  skipBotButtonText: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '600',
  },
  waitingText: {
    color: COLORS.textMuted,
    fontStyle: 'italic',
    fontSize: 15,
    textAlign: 'center',
    paddingVertical: 10,
  },
  utilityRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 2,
  },
  utilityButton: {
    flex: 1,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: 'center',
  },
  utilityDisabled: {
    opacity: 0.4,
  },
  utilityText: {
    color: COLORS.textMuted,
    fontSize: 13,
    fontWeight: '600',
  },
  endContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 28,
  },
  endEmoji: {
    fontSize: 56,
    marginBottom: 14,
  },
  endTitle: {
    fontSize: 28,
    fontWeight: '800',
    color: COLORS.gold,
    marginBottom: 10,
  },
  endSubtitle: {
    fontSize: 16,
    color: COLORS.textMuted,
    textAlign: 'center',
    maxWidth: 420,
    lineHeight: 24,
    marginBottom: 28,
  },
  endActions: {
    width: '100%',
    maxWidth: 340,
    gap: 12,
  },
  primaryButton: {
    backgroundColor: COLORS.crimson,
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: 'center',
  },
  primaryButtonText: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '700',
  },
  secondaryButton: {
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
  },
  secondaryButtonText: {
    color: COLORS.gold,
    fontSize: 15,
    fontWeight: '700',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 540,
    maxHeight: '80%',
    backgroundColor: COLORS.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 18,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  modalTitle: {
    color: COLORS.gold,
    fontSize: 17,
    fontWeight: '800',
  },
  modalClose: {
    color: COLORS.textMuted,
    fontSize: 20,
    paddingHorizontal: 6,
  },
  modalList: {
    maxHeight: 440,
  },
  sceneItem: {
    padding: 12,
    borderRadius: 12,
    marginBottom: 8,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  sceneItemActive: {
    borderColor: COLORS.gold,
    backgroundColor: COLORS.goldSoft,
  },
  sceneItemTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  sceneItemTitle: {
    color: COLORS.text,
    fontWeight: '700',
    fontSize: 14,
    flex: 1,
  },
  sceneItemTitleActive: {
    color: COLORS.gold,
  },
  sceneItemLine: {
    color: COLORS.textMuted,
    fontSize: 12,
  },
  sceneItemMeta: {
    color: COLORS.textMuted,
    fontSize: 12,
    marginTop: 4,
    fontStyle: 'italic',
  },
});
