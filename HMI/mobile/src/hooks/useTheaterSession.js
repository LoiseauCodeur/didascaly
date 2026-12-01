import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as SignalR from '@microsoft/signalr';
import { buildEndpoints, DEFAULT_ROOM_ID, getDefaultHost } from '../config';
import { SPECTATOR_ROLE } from '../theme';

export function useTheaterSession() {
  const [host, setHost] = useState(() => getDefaultHost());
  const [roomId, setRoomId] = useState(DEFAULT_ROOM_ID);
  const [playerName, setPlayerName] = useState('');

  const [isJoined, setIsJoined] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [connectionError, setConnectionError] = useState(null);

  const [playData, setPlayData] = useState(null);
  const [currentLineIndex, setCurrentLineIndex] = useState(0);
  const [takenRoles, setTakenRoles] = useState([]);
  const [roleOwners, setRoleOwners] = useState({});
  const [connectedCount, setConnectedCount] = useState(0);
  const [myCharacter, setMyCharacter] = useState(null);
  const [roleError, setRoleError] = useState(null);

  const [apiHealth, setApiHealth] = useState({ checked: false, online: false });
  const [iaHealth, setIaHealth] = useState({ checked: false, online: false, ttsReady: false, sttReady: false });

  const connectionRef = useRef(null);
  const activeRoomRef = useRef(DEFAULT_ROOM_ID);
  const activeNameRef = useRef('');

  const endpoints = useMemo(() => buildEndpoints(host), [host]);

  const checkServicesHealth = useCallback(async (targetHost) => {
    const target = buildEndpoints(targetHost ?? host);

    const apiPromise = fetch(target.healthUrl)
      .then((res) => ({ checked: true, online: res.ok }))
      .catch(() => ({ checked: true, online: false }));

    const iaPromise = fetch(target.iaHealthUrl)
      .then(async (res) => {
        if (!res.ok) return { checked: true, online: false, ttsReady: false, sttReady: false };
        const data = await res.json();
        return {
          checked: true,
          online: true,
          ttsReady: Boolean(data.tts_ready),
          sttReady: Boolean(data.stt_ready),
        };
      })
      .catch(() => ({ checked: true, online: false, ttsReady: false, sttReady: false }));

    const [apiResult, iaResult] = await Promise.all([apiPromise, iaPromise]);
    setApiHealth(apiResult);
    setIaHealth(iaResult);
    return { apiResult, iaResult };
  }, [host]);

  useEffect(() => {
    checkServicesHealth(host);
  }, [host, checkServicesHealth]);

  const applySnapshot = useCallback((snapshot) => {
    if (!snapshot) return;
    if (typeof snapshot.currentLineIndex === 'number') {
      setCurrentLineIndex(snapshot.currentLineIndex);
    }
    if (Array.isArray(snapshot.takenRoles)) {
      setTakenRoles(snapshot.takenRoles);
    }
    if (snapshot.roleOwners && typeof snapshot.roleOwners === 'object') {
      setRoleOwners(snapshot.roleOwners);
    }
    if (typeof snapshot.connectedCount === 'number') {
      setConnectedCount(snapshot.connectedCount);
    }
  }, []);

  const disconnectFromRoom = useCallback(async () => {
    const conn = connectionRef.current;
    connectionRef.current = null;
    if (conn) {
      try {
        await conn.stop();
      } catch {
        // Ignore stop errors during teardown.
      }
    }
    setIsJoined(false);
    setMyCharacter(null);
    setTakenRoles([]);
    setRoleOwners({});
    setConnectedCount(0);
    setRoleError(null);
  }, []);

  useEffect(() => {
    return () => {
      if (connectionRef.current) {
        connectionRef.current.stop().catch(() => {});
      }
    };
  }, []);

  const connectToRoom = useCallback(async ({ targetHost, targetRoomId, targetPlayerName }) => {
    const cleanRoom = (targetRoomId || DEFAULT_ROOM_ID).trim().toUpperCase() || DEFAULT_ROOM_ID;
    const cleanName = (targetPlayerName || '').trim() || 'Comédien';
    const targetEndpoints = buildEndpoints(targetHost ?? host);

    setHost(targetEndpoints.host);
    setRoomId(cleanRoom);
    setPlayerName(cleanName);
    activeRoomRef.current = cleanRoom;
    activeNameRef.current = cleanName;

    setIsConnecting(true);
    setConnectionError(null);
    setRoleError(null);

    try {
      await disconnectFromRoom();

      const playResponse = await fetch(targetEndpoints.playUrl);
      if (!playResponse.ok) {
        throw new Error(`Impossible de charger le script (HTTP ${playResponse.status})`);
      }
      const loadedPlay = await playResponse.json();
      setPlayData(loadedPlay);

      const newConnection = new SignalR.HubConnectionBuilder()
        .withUrl(targetEndpoints.hubUrl)
        .withAutomaticReconnect()
        .configureLogging(SignalR.LogLevel.Warning)
        .build();

      newConnection.on('ReceiveLineUpdate', (lineIndex) => {
        if (typeof lineIndex === 'number') {
          setCurrentLineIndex(lineIndex);
        }
      });

      newConnection.on('ReceiveRolesUpdate', (roles) => {
        if (Array.isArray(roles)) {
          setTakenRoles(roles);
        }
      });

      newConnection.on('ReceiveRoomState', (snapshot) => {
        applySnapshot(snapshot);
      });

      newConnection.onreconnected(async () => {
        try {
          const snapshot = await newConnection.invoke(
            'JoinRoom',
            activeRoomRef.current,
            activeNameRef.current
          );
          applySnapshot(snapshot);
        } catch {
          // Reconnect recovery failed silently; next user action will resync.
        }
      });

      await newConnection.start();
      connectionRef.current = newConnection;

      const initialSnapshot = await newConnection.invoke('JoinRoom', cleanRoom, cleanName);
      applySnapshot(initialSnapshot);

      setApiHealth({ checked: true, online: true });
      setIsJoined(true);
      checkServicesHealth(targetEndpoints.host);
    } catch (err) {
      setConnectionError(
        err?.message || `Connexion impossible à ${targetEndpoints.apiBaseUrl}`
      );
      setIsJoined(false);
    } finally {
      setIsConnecting(false);
    }
  }, [host, disconnectFromRoom, applySnapshot, checkServicesHealth]);

  const chooseRole = useCallback(async (characterName) => {
    const conn = connectionRef.current;
    if (!conn) return false;

    setRoleError(null);
    try {
      const success = await conn.invoke(
        'ChooseRole',
        activeRoomRef.current,
        characterName,
        activeNameRef.current
      );
      if (success) {
        setMyCharacter(characterName);
        return true;
      }

      setRoleError(`Le rôle ${characterName} vient d'être réservé par un autre joueur.`);
      return false;
    } catch (err) {
      setRoleError(err?.message || "Erreur lors de la réservation du rôle.");
      return false;
    }
  }, []);

  const enterAsSpectator = useCallback(async () => {
    const conn = connectionRef.current;
    if (conn) {
      try {
        await conn.invoke('ReleaseRole', activeRoomRef.current);
      } catch {
        // Ignore if no role was held.
      }
    }
    setRoleError(null);
    setMyCharacter(SPECTATOR_ROLE);
  }, []);

  const releaseRoleAndReturnToCasting = useCallback(async () => {
    const conn = connectionRef.current;
    if (conn) {
      try {
        await conn.invoke('ReleaseRole', activeRoomRef.current);
      } catch {
        // Ignore release errors.
      }
    }
    setMyCharacter(null);
    setRoleError(null);
  }, []);

  const nextLine = useCallback(async (expectedIndexOverride) => {
    const conn = connectionRef.current;
    if (!conn) return false;
    const expected = typeof expectedIndexOverride === 'number' ? expectedIndexOverride : currentLineIndex;
    try {
      return await conn.invoke('NextLine', activeRoomRef.current, expected);
    } catch {
      return false;
    }
  }, [currentLineIndex]);

  const previousLine = useCallback(async () => {
    const conn = connectionRef.current;
    if (!conn) return false;
    try {
      return await conn.invoke('PreviousLine', activeRoomRef.current, currentLineIndex);
    } catch {
      return false;
    }
  }, [currentLineIndex]);

  const resetRoom = useCallback(async () => {
    const conn = connectionRef.current;
    if (!conn) return;
    try {
      const snapshot = await conn.invoke('ResetRoom', activeRoomRef.current);
      applySnapshot(snapshot);
    } catch {
      // Ignore transient errors.
    }
  }, [applySnapshot]);

  return {
    host,
    setHost,
    roomId,
    setRoomId,
    playerName,
    setPlayerName,
    endpoints,
    isJoined,
    isConnecting,
    connectionError,
    playData,
    currentLineIndex,
    takenRoles,
    roleOwners,
    connectedCount,
    myCharacter,
    roleError,
    apiHealth,
    iaHealth,
    checkServicesHealth,
    connectToRoom,
    disconnectFromRoom,
    chooseRole,
    enterAsSpectator,
    releaseRoleAndReturnToCasting,
    nextLine,
    previousLine,
    resetRoom,
  };
}
