using System;

namespace Didascaly.Core.Models;

public class RehearsalSession
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string RoomId { get; set; } = string.Empty;
    public string PlayTitle { get; set; } = string.Empty;
    public int CurrentLineIndex { get; set; }
    public int TotalLines { get; set; }
    public string ActiveRolesSummary { get; set; } = string.Empty;
    public DateTime StartedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime LastUpdatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime? CompletedAtUtc { get; set; }
}
