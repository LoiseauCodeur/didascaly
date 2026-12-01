using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using Didascaly.Core.Interfaces;
using Didascaly.Core.Models;
using Microsoft.AspNetCore.Mvc;

namespace Didascaly.Api.Controllers;

[ApiController]
[Route("api")]
public class SessionsController : ControllerBase
{
    private readonly IRehearsalSessionRepository _sessionRepository;
    private readonly IPlayRepository _playRepository;
    private readonly IRoomManager _roomManager;

    public SessionsController(
        IRehearsalSessionRepository sessionRepository,
        IPlayRepository playRepository,
        IRoomManager roomManager)
    {
        _sessionRepository = sessionRepository;
        _playRepository = playRepository;
        _roomManager = roomManager;
    }

    [HttpGet("health")]
    public IActionResult GetHealth()
    {
        IReadOnlyList<PlaySummary> plays = _playRepository.GetAvailablePlays();
        IReadOnlyList<RoomStateSnapshot> activeRooms = _roomManager.GetActiveRooms();
        return Ok(new
        {
            status = "healthy",
            service = "Didascaly.Api",
            timestampUtc = DateTime.UtcNow,
            availablePlays = plays.Count,
            activeRooms = activeRooms.Count
        });
    }

    [HttpGet("rooms")]
    public ActionResult<IReadOnlyList<ActiveRoomSummary>> GetActiveRooms()
    {
        IReadOnlyList<RoomStateSnapshot> activeSnapshots = _roomManager.GetActiveRooms();
        List<ActiveRoomSummary> summaries = new List<ActiveRoomSummary>(activeSnapshots.Count);

        foreach (RoomStateSnapshot snapshot in activeSnapshots)
        {
            Play? play = _playRepository.GetPlay(snapshot.PlaySlug);
            summaries.Add(new ActiveRoomSummary
            {
                RoomId = snapshot.RoomId,
                PlaySlug = snapshot.PlaySlug,
                PlayTitle = play?.Metadata.Title ?? snapshot.PlaySlug,
                CurrentLineIndex = snapshot.CurrentLineIndex,
                TotalLines = snapshot.TotalLines,
                ConnectedCount = snapshot.ConnectedCount,
                TakenRolesCount = snapshot.TakenRoles.Count
            });
        }

        return Ok(summaries);
    }

    [HttpGet("sessions")]
    public async Task<ActionResult<IReadOnlyList<RehearsalSession>>> GetRecentSessions(
        [FromQuery] int limit = 20,
        CancellationToken cancellationToken = default)
    {
        IReadOnlyList<RehearsalSession> sessions =
            await _sessionRepository.GetRecentSessionsAsync(limit, cancellationToken);

        return Ok(sessions);
    }
}
