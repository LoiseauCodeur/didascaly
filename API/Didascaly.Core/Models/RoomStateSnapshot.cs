using System.Collections.Generic;

namespace Didascaly.Core.Models;

public sealed class RoomStateSnapshot
{
    public string RoomId { get; init; } = string.Empty;
    public string PlaySlug { get; init; } = "le-malade-imaginaire";
    public int CurrentLineIndex { get; init; }
    public int TotalLines { get; init; }
    public List<string> TakenRoles { get; init; } = new List<string>();
    public Dictionary<string, string> RoleOwners { get; init; } = new Dictionary<string, string>();
    public int ConnectedCount { get; init; }
    public bool IsCompleted => TotalLines > 0 && CurrentLineIndex >= TotalLines;
}

public sealed class ActiveRoomSummary
{
    public string RoomId { get; init; } = string.Empty;
    public string PlaySlug { get; init; } = string.Empty;
    public string PlayTitle { get; init; } = string.Empty;
    public int CurrentLineIndex { get; init; }
    public int TotalLines { get; init; }
    public int ConnectedCount { get; init; }
    public int TakenRolesCount { get; init; }
}

public sealed class LineTransitionResult
{
    public bool Changed { get; init; }
    public int CurrentLineIndex { get; init; }
    public RoomStateSnapshot Snapshot { get; init; } = new RoomStateSnapshot();
}

public sealed class DisconnectRoomUpdate
{
    public string RoomId { get; init; } = string.Empty;
    public RoomStateSnapshot Snapshot { get; init; } = new RoomStateSnapshot();
}
