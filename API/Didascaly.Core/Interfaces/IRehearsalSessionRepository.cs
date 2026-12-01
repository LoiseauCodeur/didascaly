using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using Didascaly.Core.Models;

namespace Didascaly.Core.Interfaces;

public interface IRehearsalSessionRepository
{
    Task UpsertProgressAsync(
        string roomId,
        string playTitle,
        int currentLineIndex,
        int totalLines,
        IReadOnlyDictionary<string, string> roleOwners,
        CancellationToken cancellationToken = default);

    Task<IReadOnlyList<RehearsalSession>> GetRecentSessionsAsync(
        int limit = 20,
        CancellationToken cancellationToken = default);
}
