import { useEffect, useState, useRef } from 'react';
import { StyleSheet, Text, View, Button, ActivityIndicator, ScrollView, TouchableOpacity } from 'react-native';
import * as SignalR from '@microsoft/signalr';
import { Audio } from 'expo-av';

// ⚠️ N'oublie pas de vérifier ton adresse IP !
const IP_ADDRESS = "192.168.1.18"; 
const API_URL = `http://${IP_ADDRESS}:5000/hubs/theater`;
const FETCH_URL = `http://${IP_ADDRESS}:5000/api/play/moliere`;
const ROOM_ID = "SALLE_MOLIERE";

export default function App() {
  const [connection, setConnection] = useState(null);
  const [currentLineIndex, setCurrentLineIndex] = useState(0);
  const [isConnected, setIsConnected] = useState(false);
  const [playData, setPlayData] = useState(null);
  
  const [myCharacter, setMyCharacter] = useState(null);
  const [takenRoles, setTakenRoles] = useState([]);

  const [isRecording, setIsRecording] = useState(false);
  const recordingRef = useRef(null);

  // 1. Initialisation
  useEffect(() => {
    fetch(FETCH_URL)
      .then(response => response.json())
      .then(data => setPlayData(data))
      .catch(err => console.error("Erreur de chargement du script:", err));

    const newConnection = new SignalR.HubConnectionBuilder()
      .withUrl(API_URL)
      .withAutomaticReconnect()
      .build();

    setConnection(newConnection);
  }, []);

  // 2. Connexion WebSockets
  useEffect(() => {
    if (connection) {
      connection.start()
        .then(() => {
          setIsConnected(true);
          connection.invoke("JoinRoom", ROOM_ID);
          
          connection.on("ReceiveLineUpdate", (lineIndex) => {
            setCurrentLineIndex(lineIndex);
          });

          connection.on("ReceiveRolesUpdate", (roles) => {
            setTakenRoles(roles);
          });
        })
        .catch(e => console.log("Erreur SignalR : ", e));
    }
  }, [connection]);

  const handleNextLine = async () => {
    if (connection) {
      await connection.invoke("NextLine", ROOM_ID);
    }
  };

  const startRecording = async () => {
    try {
      const permission = await Audio.requestPermissionsAsync();
      if (permission.status !== 'granted') return;

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });

      const { recording } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      recordingRef.current = recording;
      setIsRecording(true);
    } catch (err) {
      console.error('Failed to start recording', err);
    }
  };

  const stopRecording = async () => {
    if (!recordingRef.current) return;
    setIsRecording(false);
    
    try {
      await recordingRef.current.stopAndUnloadAsync();
      const uri = recordingRef.current.getURI();
      recordingRef.current = null;

      const formData = new FormData();
      formData.append('file', {
        uri,
        name: 'recording.m4a',
        type: 'audio/m4a',
      });

      const response = await fetch(`http://${IP_ADDRESS}:8000/transcribe`, {
        method: 'POST',
        body: formData,
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      const result = await response.json();
      console.log("Transcription: ", result.text);

      if (result.text && result.text.trim().length > 0) {
        handleNextLine();
      }
    } catch (err) {
      console.error('Failed to stop recording or upload', err);
    }
  };

  // 🛠️ CORRECTION 1 : Optimistic UI et Try/Catch
  const handleChooseRole = async (charName) => {
    try {
      setMyCharacter(charName); // On change l'écran immédiatement (sans attendre le serveur)
      if (connection) {
        await connection.invoke("ChooseRole", ROOM_ID, charName);
      }
    } catch (error) {
      console.error("Erreur lors de l'envoi du rôle :", error);
    }
  };

  const soundRef = useRef(null);

  // 🛠️ CORRECTION 2 : LE MOTEUR DU ROBOT (TTS avec micro-service XTTS-v2)
  useEffect(() => {
    // SÉCURITÉ : On bloque le robot si le joueur est encore dans le menu de sélection
    if (!myCharacter) return; 
    
    if (!playData || !playData.script[currentLineIndex]) return;

    const currentLine = playData.script[currentLineIndex];

    const isBotTurn = currentLine.type === "dialogue" && currentLine.character !== myCharacter;

    const playBotAudio = async () => {
      try {
        if (soundRef.current) {
          await soundRef.current.unloadAsync();
          soundRef.current = null;
        }

        if (isBotTurn && currentLine.content) {
          const textParam = encodeURIComponent(currentLine.content);
          const ttsUrl = `http://${IP_ADDRESS}:8000/synthesize?text=${textParam}&language=fr`;
          
          const { sound: newSound } = await Audio.Sound.createAsync(
            { uri: ttsUrl },
            { shouldPlay: true }
          );
          
          soundRef.current = newSound;

          newSound.setOnPlaybackStatusUpdate((status) => {
            if (status.didJustFinish) {
              handleNextLine();
            }
          });
        }
      } catch (error) {
        console.error("Erreur de lecture TTS :", error);
        // Si l'audio échoue, on passe quand même à la ligne suivante pour ne pas bloquer
        handleNextLine();
      }
    };

    playBotAudio();

    return () => {
      if (soundRef.current) {
        soundRef.current.unloadAsync();
      }
    };
  }, [currentLineIndex, myCharacter, playData]); 

  if (!playData || !isConnected) {
    return (
      <View style={styles.container}>
        <ActivityIndicator size="large" color="#0000ff" />
        <Text>Chargement de la scène...</Text>
      </View>
    );
  }

  // --- ÉCRAN : Choix du personnage ---
  if (!myCharacter) {
    return (
      <View style={styles.container}>
        <Text style={styles.title}>Choisissez votre rôle</Text>
        <ScrollView>
          {playData.characters.map((char) => {
            const isTaken = takenRoles.includes(char.name);

            return (
              <TouchableOpacity 
                key={char.name} 
                style={isTaken ? styles.roleButtonDisabled : styles.roleButton}
                disabled={isTaken}
                onPress={() => handleChooseRole(char.name)}
              >
                <Text style={styles.roleButtonText}>
                  {char.name} {isTaken ? "(Déjà pris)" : ""}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>
    );
  }

  // --- ÉCRAN DE JEU ---
  const currentLine = playData.script[currentLineIndex];
  
  // 🛠️ CORRECTION 3 : L'ordre ! On vérifie si la ligne existe AVANT de lire '.type'
  if (!currentLine) {
    return (
      <View style={styles.container}>
        <Text style={styles.title}>🎭 Fin de la scène !</Text>
        <Text style={styles.room}>Bravo à tous pour cette lecture.</Text>
        <Button 
          title="Relancer le serveur pour recommencer" 
          disabled={true} 
        />
      </View>
    );
  }

  // VÉRIFICATION DU TOUR
  const isMyTurn = currentLine.type === "dialogue" && currentLine.character === myCharacter;
  const isHeader = currentLine.type === "header"; 
  const isDidascalyOnly = currentLine.type === "dialogue" && !currentLine.content && currentLine.didascaly;
  const canClickNext = isHeader || isDidascalyOnly;

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{playData.metadata.title}</Text>
      <Text style={styles.room}>Vous jouez : {myCharacter}</Text>

      <ScrollView contentContainerStyle={styles.scriptArea}>
        {currentLine.type === "header" ? (
          <Text style={styles.headerText}>{currentLine.content}</Text>
        ) : (
          <>
            <Text style={styles.characterName}>{currentLine.character}</Text>
            {currentLine.didascaly && (
              <Text style={styles.didascalyText}>({currentLine.didascaly})</Text>
            )}
            <Text style={styles.dialogueText}>{currentLine.content}</Text>
          </>
        )}
      </ScrollView>
          
      <View style={styles.footer}>
        {isMyTurn ? (
           <TouchableOpacity 
             style={[styles.recordButton, isRecording && styles.recordButtonActive]}
             onPressIn={startRecording}
             onPressOut={stopRecording}
           >
             <Text style={styles.recordButtonText}>
               {isRecording ? "🎙️ Enregistrement..." : "🎙️ Maintenir pour parler"}
             </Text>
           </TouchableOpacity>
        ) : canClickNext ? (
           <Button 
             title="J'ai fini ! (Suivant ➡️)" 
             onPress={handleNextLine} 
             color="#2ecc71"
           />
        ) : (
           <Text style={styles.waitingText}>
             ⏳ C'est au tour de {currentLine.character}...
           </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff', paddingTop: 60 },
  title: { fontSize: 24, fontWeight: 'bold', textAlign: 'center', marginBottom: 20 },
  room: { fontSize: 16, color: '#e74c3c', textAlign: 'center', fontWeight: 'bold', marginBottom: 20 },
  scriptArea: { paddingHorizontal: 20, flexGrow: 1, justifyContent: 'center' },
  headerText: { fontSize: 20, fontWeight: 'bold', textAlign: 'center', color: '#8e44ad' },
  characterName: { fontSize: 22, fontWeight: 'bold', color: '#2c3e50', textAlign: 'center' },
  didascalyText: { fontSize: 16, fontStyle: 'italic', color: '#7f8c8d', textAlign: 'center', marginBottom: 10 },
  dialogueText: { fontSize: 18, lineHeight: 28, textAlign: 'center', marginTop: 10 },
  footer: { padding: 30, paddingBottom: 50, backgroundColor: '#f8f9fa', alignItems: 'center' },
  
  roleButton: { backgroundColor: '#3498db', padding: 15, margin: 10, borderRadius: 8 },
  roleButtonDisabled: { backgroundColor: '#bdc3c7', padding: 15, margin: 10, borderRadius: 8 },
  roleButtonText: { color: 'white', textAlign: 'center', fontSize: 18, fontWeight: 'bold' },
  waitingText: { color: '#7f8c8d', fontStyle: 'italic', fontSize: 16 },
  recordButton: { backgroundColor: '#e74c3c', padding: 20, borderRadius: 30, width: '80%', alignItems: 'center' },
  recordButtonActive: { backgroundColor: '#c0392b', transform: [{ scale: 0.95 }] },
  recordButtonText: { color: 'white', fontSize: 18, fontWeight: 'bold' }
});