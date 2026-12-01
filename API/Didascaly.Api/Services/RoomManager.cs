using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using Didascaly.Core.Interfaces;
using Didascaly.Core.Models;

namespace Didascaly.Api.Services;

public class RoomManager : IRoomManager
{
    private sealed class RoomRuntimeState
    {
        public object SyncRoot { get; } = new object();
        public string PlaySlug { get; set; } = PlayRepository.DefaultPlaySlug;
        public int CurrentLineIndex { get; set; }
        public int TotalLines { get; set; }
        public Dictionary<string, string> RoleToConnectionId { get; } = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        public Dictionary<string, string> RoleToPlayerName { get; } = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        public Dictionary<string, string> ConnectionToPlayerName { get; } = new Dictionary<string, string>(StringComparer.Ordinal);
    }

    private readonly ConcurrentDictionary<string, RoomRuntimeState> _rooms =
        new ConcurrentDictionary<string, RoomRuntimeState>(StringComparer.OrdinalIgnoreCase);

    private readonly ConcurrentDictionary<string, HashSet<string>> _connectionRooms =
        new ConcurrentDictionary<string, HashSet<string>>(StringComparer.Ordinal);

    public RoomStateSnapshot JoinRoom(
        string roomId,
        string connectionId,
        string playerName,
        int totalLines,
        string? initialPlaySlug = null)
    {
        string normalizedRoomId = NormalizeRoomId(roomId);
        string safePlayerName = NormalizePlayerName(playerName, connectionId);
        RoomRuntimeState state = _rooms.GetOrAdd(normalizedRoomId, _ => new RoomRuntimeState());

        HashSet<string> joinedRooms = _connectionRooms.GetOrAdd(connectionId, _ => new HashSet<string>(StringComparer.OrdinalIgnoreCase));
        lock (joinedRooms)
        {
            joinedRooms.Add(normalizedRoomId);
        }

        lock (state.SyncRoot)
        {
            bool isRoomEmpty = state.ConnectionToPlayerName.Count == 0;
            // Only apply preferred initial play when the room has no active participants yet.
            if (isRoomEmpty && !string.IsNullOrWhiteSpace(initialPlaySlug))
            {
                state.PlaySlug = initialPlaySlug.Trim().ToLowerInvariant();
                state.CurrentLineIndex = 0;
                state.RoleToConnectionId.Clear();
                state.RoleToPlayerName.Clear();
            }

            if ((isRoomEmpty || state.TotalLines == 0) && totalLines > 0)
            {
                state.TotalLines = totalLines;
            }

            state.ConnectionToPlayerName[connectionId] = safePlayerName;
            return BuildSnapshotLocked(normalizedRoomId, state);
        }
    }

    public string GetRoomPlaySlug(string roomId)
    {
        string normalizedRoomId = NormalizeRoomId(roomId);
        if (!_rooms.TryGetValue(normalizedRoomId, out RoomRuntimeState? state))
        {
            return PlayRepository.DefaultPlaySlug;
        }

        lock (state.SyncRoot)
        {
            return state.PlaySlug;
        }
    }

    public int GetCurrentLine(string roomId)
    {
        string normalizedRoomId = NormalizeRoomId(roomId);
        if (!_rooms.TryGetValue(normalizedRoomId, out RoomRuntimeState? state))
        {
            return 0;
        }

        lock (state.SyncRoot)
        {
            return state.CurrentLineIndex;
        }
    }

    public List<string> GetTakenRoles(string roomId)
    {
        string normalizedRoomId = NormalizeRoomId(roomId);
        if (!_rooms.TryGetValue(normalizedRoomId, out RoomRuntimeState? state))
        {
            return new List<string>();
        }

        lock (state.SyncRoot)
        {
            return state.RoleToConnectionId.Keys.ToList();
        }
    }

    public RoomStateSnapshot GetRoomState(string roomId, int totalLines)
    {
        string normalizedRoomId = NormalizeRoomId(roomId);
        RoomRuntimeState state = _rooms.GetOrAdd(normalizedRoomId, _ => new RoomRuntimeState());

        lock (state.SyncRoot)
        {
            if (totalLines > 0 && state.TotalLines == 0)
            {
                state.TotalLines = totalLines;
            }

            return BuildSnapshotLocked(normalizedRoomId, state);
        }
    }

    public IReadOnlyList<RoomStateSnapshot> GetActiveRooms()
    {
        List<RoomStateSnapshot> activeRooms = new List<RoomStateSnapshot>();

        foreach (KeyValuePair<string, RoomRuntimeState> entry in _rooms)
        {
            lock (entry.Value.SyncRoot)
            {
                if (entry.Value.ConnectionToPlayerName.Count > 0)
                {
                    activeRooms.Add(BuildSnapshotLocked(entry.Key, entry.Value));
                }
            }
        }

        return activeRooms
            .OrderByDescending(room => room.ConnectedCount)
            .ThenBy(room => room.RoomId, StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    public RoomStateSnapshot SelectPlay(string roomId, string playSlug, int totalLines)
    {
        string normalizedRoomId = NormalizeRoomId(roomId);
        RoomRuntimeState state = _rooms.GetOrAdd(normalizedRoomId, _ => new RoomRuntimeState());

        lock (state.SyncRoot)
        {
            state.PlaySlug = string.IsNullOrWhiteSpace(playSlug)
                ? PlayRepository.DefaultPlaySlug
                : playSlug.Trim().ToLowerInvariant();
            state.CurrentLineIndex = 0;
            state.TotalLines = totalLines;
            state.RoleToConnectionId.Clear();
            state.RoleToPlayerName.Clear();

            return BuildSnapshotLocked(normalizedRoomId, state);
        }
    }

    public LineTransitionResult AdvanceLine(string roomId, int expectedIndex, int totalLines)
    {
        string normalizedRoomId = NormalizeRoomId(roomId);
        RoomRuntimeState state = _rooms.GetOrAdd(normalizedRoomId, _ => new RoomRuntimeState());

        lock (state.SyncRoot)
        {
            if (totalLines > 0)
            {
                state.TotalLines = totalLines;
            }

            int upperBound = state.TotalLines > 0 ? state.TotalLines : int.MaxValue;

            if (state.CurrentLineIndex != expectedIndex || state.CurrentLineIndex >= upperBound)
            {
                return new LineTransitionResult
                {
                    Changed = false,
                    CurrentLineIndex = state.CurrentLineIndex,
                    Snapshot = BuildSnapshotLocked(normalizedRoomId, state)
                };
            }

            state.CurrentLineIndex += 1;

            return new LineTransitionResult
            {
                Changed = true,
                CurrentLineIndex = state.CurrentLineIndex,
                Snapshot = BuildSnapshotLocked(normalizedRoomId, state)
            };
        }
    }

    public LineTransitionResult PreviousLine(string roomId, int expectedIndex, int totalLines)
    {
        string normalizedRoomId = NormalizeRoomId(roomId);
        RoomRuntimeState state = _rooms.GetOrAdd(normalizedRoomId, _ => new RoomRuntimeState());

        lock (state.SyncRoot)
        {
            if (totalLines > 0)
            {
                state.TotalLines = totalLines;
            }

            if (state.CurrentLineIndex != expectedIndex || state.CurrentLineIndex <= 0)
            {
                return new LineTransitionResult
                {
                    Changed = false,
                    CurrentLineIndex = state.CurrentLineIndex,
                    Snapshot = BuildSnapshotLocked(normalizedRoomId, state)
                };
            }

            state.CurrentLineIndex -= 1;

            return new LineTransitionResult
            {
                Changed = true,
                CurrentLineIndex = state.CurrentLineIndex,
                Snapshot = BuildSnapshotLocked(normalizedRoomId, state)
            };
        }
    }

    public LineTransitionResult JumpToLine(string roomId, int targetIndex, int totalLines)
    {
        string normalizedRoomId = NormalizeRoomId(roomId);
        RoomRuntimeState state = _rooms.GetOrAdd(normalizedRoomId, _ => new RoomRuntimeState());

        lock (state.SyncRoot)
        {
            if (totalLines > 0)
            {
                state.TotalLines = totalLines;
            }

            int upperBound = state.TotalLines > 0 ? state.TotalLines : int.MaxValue;
            int clampedIndex = Math.Clamp(targetIndex, 0, upperBound);
            bool changed = clampedIndex != state.CurrentLineIndex;
            state.CurrentLineIndex = clampedIndex;

            return new LineTransitionResult
            {
                Changed = changed,
                CurrentLineIndex = state.CurrentLineIndex,
                Snapshot = BuildSnapshotLocked(normalizedRoomId, state)
            };
        }
    }

    public RoomStateSnapshot ResetRoom(string roomId, int totalLines)
    {
        string normalizedRoomId = NormalizeRoomId(roomId);
        RoomRuntimeState state = _rooms.GetOrAdd(normalizedRoomId, _ => new RoomRuntimeState());

        lock (state.SyncRoot)
        {
            if (totalLines > 0)
            {
                state.TotalLines = totalLines;
            }

            state.CurrentLineIndex = 0;
            return BuildSnapshotLocked(normalizedRoomId, state);
        }
    }

    public bool TakeRole(string roomId, string connectionId, string characterName, string playerName)
    {
        if (string.IsNullOrWhiteSpace(characterName))
        {
            return false;
        }

        string normalizedRoomId = NormalizeRoomId(roomId);
        string trimmedCharacter = characterName.Trim();
        string safePlayerName = NormalizePlayerName(playerName, connectionId);
        RoomRuntimeState state = _rooms.GetOrAdd(normalizedRoomId, _ => new RoomRuntimeState());

        HashSet<string> joinedRooms = _connectionRooms.GetOrAdd(connectionId, _ => new HashSet<string>(StringComparer.OrdinalIgnoreCase));
        lock (joinedRooms)
        {
            joinedRooms.Add(normalizedRoomId);
        }

        lock (state.SyncRoot)
        {
            state.ConnectionToPlayerName[connectionId] = safePlayerName;

            if (state.RoleToConnectionId.TryGetValue(trimmedCharacter, out string? existingOwner))
            {
                if (!string.Equals(existingOwner, connectionId, StringComparison.Ordinal))
                {
                    return false;
                }

                state.RoleToPlayerName[trimmedCharacter] = safePlayerName;
                return true;
            }

            ReleaseConnectionRolesLocked(state, connectionId);

            state.RoleToConnectionId[trimmedCharacter] = connectionId;
            state.RoleToPlayerName[trimmedCharacter] = safePlayerName;
            return true;
        }
    }

    public bool ReleaseRole(string roomId, string connectionId)
    {
        string normalizedRoomId = NormalizeRoomId(roomId);
        if (!_rooms.TryGetValue(normalizedRoomId, out RoomRuntimeState? state))
        {
            return false;
        }

        lock (state.SyncRoot)
        {
            return ReleaseConnectionRolesLocked(state, connectionId);
        }
    }

    public IReadOnlyList<DisconnectRoomUpdate> HandleDisconnect(string connectionId)
    {
        List<DisconnectRoomUpdate> updates = new List<DisconnectRoomUpdate>();

        if (!_connectionRooms.TryRemove(connectionId, out HashSet<string>? roomsForConnection))
        {
            return updates;
        }

        List<string> roomIds;
        lock (roomsForConnection)
        {
            roomIds = roomsForConnection.ToList();
        }

        foreach (string roomId in roomIds)
        {
            if (!_rooms.TryGetValue(roomId, out RoomRuntimeState? state))
            {
                continue;
            }

            lock (state.SyncRoot)
            {
                bool removedConnection = state.ConnectionToPlayerName.Remove(connectionId);
                bool releasedRole = ReleaseConnectionRolesLocked(state, connectionId);

                if (removedConnection || releasedRole)
                {
                    updates.Add(new DisconnectRoomUpdate
                    {
                        RoomId = roomId,
                        Snapshot = BuildSnapshotLocked(roomId, state)
                    });
                }
            }
        }

        return updates;
    }

    private static bool ReleaseConnectionRolesLocked(RoomRuntimeState state, string connectionId)
    {
        List<string> rolesToRelease = state.RoleToConnectionId
            .Where(pair => string.Equals(pair.Value, connectionId, StringComparison.Ordinal))
            .Select(pair => pair.Key)
            .ToList();

        foreach (string role in rolesToRelease)
        {
            state.RoleToConnectionId.Remove(role);
            state.RoleToPlayerName.Remove(role);
        }

        return rolesToRelease.Count > 0;
    }

    private static RoomStateSnapshot BuildSnapshotLocked(string roomId, RoomRuntimeState state)
    {
        return new RoomStateSnapshot
        {
            RoomId = roomId,
            PlaySlug = state.PlaySlug,
            CurrentLineIndex = state.CurrentLineIndex,
            TotalLines = state.TotalLines,
            TakenRoles = state.RoleToConnectionId.Keys.ToList(),
            RoleOwners = new Dictionary<string, string>(state.RoleToPlayerName, StringComparer.OrdinalIgnoreCase),
            ConnectedCount = state.ConnectionToPlayerName.Count
        };
    }

    private static string NormalizeRoomId(string roomId)
    {
        return string.IsNullOrWhiteSpace(roomId)
            ? "SALLE_MOLIERE"
            : roomId.Trim().ToUpperInvariant();
    }

    private static string NormalizePlayerName(string playerName, string connectionId)
    {
        if (!string.IsNullOrWhiteSpace(playerName))
        {
            return playerName.Trim();
        }

        string suffix = connectionId.Length >= 4 ? connectionId[^4..] : connectionId;
        return $"Comédien-{suffix}";
    }
}