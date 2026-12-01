import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as SignalR from '@microsoft/signalr';
import { buildEndpoints, DEFAULT_PLAY_SLUG, DEFAULT_ROOM_ID, getDefaultHost } from '../config';
import { SPECTATOR_ROLE } from '../theme';

export function useTheaterSession() {
  const [host, setHost] = useState(() => getDefaultHost());
  const [roomId, setRoomId] = useState(DEFAULT_ROOM_ID);
  const [playerName, setPlayerName] = useState('');
  const [selectedPlaySlug, setSelectedPlaySlug] = useState(DEFAULT_PLAY_SLUG);

  const [playCatalog, setPlayCatalog] = useState([]);
  const [activeRooms, setActiveRooms] = useState([]);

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
  const endpointsRef = useRef(buildEndpoints(getDefaultHost()));

  const endpoints = useMemo(() => {
    const built = buildEndpoints(host);
    endpointsRef.current = built;
    return built;
  }, [host]);

  const fetchPlayBySlug = useCallback(async (slug, customEndpoints) => {
    const target = customEndpoints || endpointsRef.current;
    const response = await fetch(target.playBySlugUrl(slug || DEFAULT_PLAY_SLUG));
    if (!response.ok) {
      throw new Error(`Impossible de charger la pièce '${slug}' (HTTP ${response.status})`);
    }
    const loadedPlay = await response.json();
    setPlayData(loadedPlay);
    return loadedPlay;
  }, []);

  const refreshLobbyData = useCallback(async (targetHost) => {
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

    const catalogPromise = fetch(target.playsCatalogUrl)
      .then((res) => (res.ok ? res.json() : []))
      .catch(() => []);

    const roomsPromise = fetch(target.roomsUrl)
      .then((res) => (res.ok ? res.json() : []))
      .catch(() => []);

    const [apiResult, iaResult, catalog, rooms] = await Promise.all([
      apiPromise,
      iaPromise,
      catalogPromise,
      roomsPromise,
    ]);

    setApiHealth(apiResult);
    setIaHealth(iaResult);
    if (Array.isArray(catalog)) {
      setPlayCatalog(catalog);
    }
    if (Array.isArray(rooms)) {
      setActiveRooms(rooms);
    }

    return { apiResult, iaResult, catalog, rooms };
  }, [host]);

  useEffect(() => {
    refreshLobbyData(host);
  }, [host, refreshLobbyData]);

  const applySnapshot = useCallback((snapshot) => {
    if (!snapshot) return;
    if (typeof snapshot.playSlug === 'string' && snapshot.playSlug) {
      setSelectedPlaySlug(snapshot.playSlug);
    }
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

  const connectToRoom = useCallback(async ({ targetHost, targetRoomId, targetPlayerName, targetPlaySlug }) => {
    const cleanRoom = (targetRoomId || DEFAULT_ROOM_ID).trim().toUpperCase() || DEFAULT_ROOM_ID;
    const cleanName = (targetPlayerName || '').trim() || 'Comédien';
    const desiredSlug = targetPlaySlug || selectedPlaySlug || DEFAULT_PLAY_SLUG;
    const targetEndpoints = buildEndpoints(targetHost ?? host);

    setHost(targetEndpoints.host);
    endpointsRef.current = targetEndpoints;
    setRoomId(cleanRoom);
    setPlayerName(cleanName);
    activeRoomRef.current = cleanRoom;
    activeNameRef.current = cleanName;

    setIsConnecting(true);
    setConnectionError(null);
    setRoleError(null);

    try {
      await disconnectFromRoom();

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

      newConnection.on('ReceivePlayChanged', async (newPlaySlug) => {
        if (!newPlaySlug) return;
        setSelectedPlaySlug(newPlaySlug);
        setMyCharacter(null);
        setRoleError(null);
        try {
          await fetchPlayBySlug(newPlaySlug, endpointsRef.current);
        } catch (err) {
          setRoleError(err?.message || "Erreur lors du changement de pièce.");
        }
      });

      newConnection.onreconnected(async () => {
        try {
          const snapshot = await newConnection.invoke(
            'JoinRoom',
            activeRoomRef.current,
            activeNameRef.current,
            null
          );
          applySnapshot(snapshot);
        } catch {
          // Reconnect recovery failed silently; next user action will resync.
        }
      });

      await newConnection.start();
      connectionRef.current = newConnection;

      const initialSnapshot = await newConnection.invoke(
        'JoinRoom',
        cleanRoom,
        cleanName,
        desiredSlug
      );
      applySnapshot(initialSnapshot);

      // Load the authoritative play active in this room (handles joining an existing room!).
      await fetchPlayBySlug(initialSnapshot?.playSlug || desiredSlug, targetEndpoints);

      setApiHealth({ checked: true, online: true });
      setIsJoined(true);
      refreshLobbyData(targetEndpoints.host);
    } catch (err) {
      setConnectionError(
        err?.message || `Connexion impossible à ${targetEndpoints.apiBaseUrl}`
      );
      setIsJoined(false);
    } finally {
      setIsConnecting(false);
    }
  }, [host, selectedPlaySlug, disconnectFromRoom, applySnapshot, fetchPlayBySlug, refreshLobbyData]);

  const selectPlayInRoom = useCallback(async (newPlaySlug) => {
    const conn = connectionRef.current;
    if (!conn || !newPlaySlug) return;
    try {
      const snapshot = await conn.invoke('SelectPlay', activeRoomRef.current, newPlaySlug);
      if (snapshot) {
        applySnapshot(snapshot);
        setMyCharacter(null);
        await fetchPlayBySlug(snapshot.playSlug);
      }
    } catch (err) {
      setRoleError(err?.message || "Impossible de changer de pièce.");
    }
  }, [applySnapshot, fetchPlayBySlug]);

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

  const jumpToLine = useCallback(async (targetLineIndex) => {
    const conn = connectionRef.current;
    if (!conn) return;
    try {
      const snapshot = await conn.invoke('JumpToLine', activeRoomRef.current, targetLineIndex);
      applySnapshot(snapshot);
    } catch {
      // Ignore transient errors.
    }
  }, [applySnapshot]);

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
    selectedPlaySlug,
    setSelectedPlaySlug,
    playCatalog,
    activeRooms,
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
    refreshLobbyData,
    connectToRoom,
    disconnectFromRoom,
    selectPlayInRoom,
    chooseRole,
    enterAsSpectator,
    releaseRoleAndReturnToCasting,
    nextLine,
    previousLine,
    jumpToLine,
    resetRoom,
  };
}
