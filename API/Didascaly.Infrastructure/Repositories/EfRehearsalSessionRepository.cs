using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Didascaly.Core.Interfaces;
using Didascaly.Core.Models;
using Didascaly.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace Didascaly.Infrastructure.Repositories;

public class EfRehearsalSessionRepository : IRehearsalSessionRepository
{
    private readonly DidascalyDbContext _dbContext;

    public EfRehearsalSessionRepository(DidascalyDbContext dbContext)
    {
        _dbContext = dbContext;
    }

    public async Task UpsertProgressAsync(
        string roomId,
        string playTitle,
        int currentLineIndex,
        int totalLines,
        IReadOnlyDictionary<string, string> roleOwners,
        CancellationToken cancellationToken = default)
    {
        string normalizedRoomId = roomId.Trim().ToUpperInvariant();
        DateTime nowUtc = DateTime.UtcNow;
        string rolesJson = JsonSerializer.Serialize(roleOwners);

        RehearsalSession? existing = await _dbContext.RehearsalSessions
            .OrderByDescending(session => session.LastUpdatedAtUtc)
            .FirstOrDefaultAsync(
                session => session.RoomId == normalizedRoomId && session.CompletedAtUtc == null,
                cancellationToken);

        if (existing is null)
        {
            RehearsalSession newSession = new RehearsalSession
            {
                Id = Guid.NewGuid(),
                RoomId = normalizedRoomId,
                PlayTitle = playTitle,
                CurrentLineIndex = currentLineIndex,
                TotalLines = totalLines,
                ActiveRolesSummary = rolesJson,
                StartedAtUtc = nowUtc,
                LastUpdatedAtUtc = nowUtc,
                CompletedAtUtc = totalLines > 0 && currentLineIndex >= totalLines ? nowUtc : null
            };

            _dbContext.RehearsalSessions.Add(newSession);
        }
        else
        {
            existing.PlayTitle = playTitle;
            existing.CurrentLineIndex = currentLineIndex;
            existing.TotalLines = totalLines;
            existing.ActiveRolesSummary = rolesJson;
            existing.LastUpdatedAtUtc = nowUtc;

            if (totalLines > 0 && currentLineIndex >= totalLines)
            {
                existing.CompletedAtUtc = nowUtc;
            }
        }

        await _dbContext.SaveChangesAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<RehearsalSession>> GetRecentSessionsAsync(
        int limit = 20,
        CancellationToken cancellationToken = default)
    {
        int safeLimit = Math.Clamp(limit, 1, 100);

        List<RehearsalSession> sessions = await _dbContext.RehearsalSessions
            .AsNoTracking()
            .OrderByDescending(session => session.LastUpdatedAtUtc)
            .Take(safeLimit)
            .ToListAsync(cancellationToken);

        return sessions;
    }
}
