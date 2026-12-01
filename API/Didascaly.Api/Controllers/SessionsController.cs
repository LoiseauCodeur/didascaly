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

    public SessionsController(
        IRehearsalSessionRepository sessionRepository,
        IPlayRepository playRepository)
    {
        _sessionRepository = sessionRepository;
        _playRepository = playRepository;
    }

    [HttpGet("health")]
    public IActionResult GetHealth()
    {
        IReadOnlyList<PlaySummary> plays = _playRepository.GetAvailablePlays();
        return Ok(new
        {
            status = "healthy",
            service = "Didascaly.Api",
            timestampUtc = DateTime.UtcNow,
            availablePlays = plays.Count
        });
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
