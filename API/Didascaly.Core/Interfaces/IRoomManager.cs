using System.Collections.Generic;
using Didascaly.Core.Models;

namespace Didascaly.Core.Interfaces;

public interface IRoomManager
{
    RoomStateSnapshot JoinRoom(
        string roomId,
        string connectionId,
        string playerName,
        int totalLines,
        string? initialPlaySlug = null);

    string GetRoomPlaySlug(string roomId);
    int GetCurrentLine(string roomId);
    List<string> GetTakenRoles(string roomId);
    RoomStateSnapshot GetRoomState(string roomId, int totalLines);
    IReadOnlyList<RoomStateSnapshot> GetActiveRooms();

    RoomStateSnapshot SelectPlay(string roomId, string playSlug, int totalLines);
    LineTransitionResult AdvanceLine(string roomId, int expectedIndex, int totalLines);
    LineTransitionResult PreviousLine(string roomId, int expectedIndex, int totalLines);
    LineTransitionResult JumpToLine(string roomId, int targetIndex, int totalLines);
    RoomStateSnapshot ResetRoom(string roomId, int totalLines);

    bool TakeRole(string roomId, string connectionId, string characterName, string playerName);
    bool ReleaseRole(string roomId, string connectionId);
    IReadOnlyList<DisconnectRoomUpdate> HandleDisconnect(string connectionId);
}
