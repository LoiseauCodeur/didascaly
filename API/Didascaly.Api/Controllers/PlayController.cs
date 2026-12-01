using System.Collections.Generic;
using Didascaly.Core.Interfaces;
using Didascaly.Core.Models;
using Microsoft.AspNetCore.Mvc;

namespace Didascaly.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class PlayController : ControllerBase
{
    private readonly IPlayRepository _playRepository;

    public PlayController(IPlayRepository playRepository)
    {
        _playRepository = playRepository;
    }

    [HttpGet]
    public ActionResult<IReadOnlyList<PlaySummary>> GetAvailablePlays()
    {
        IReadOnlyList<PlaySummary> plays = _playRepository.GetAvailablePlays();
        return Ok(plays);
    }

    [HttpGet("moliere")]
    public ActionResult<Play> GetMoliere()
    {
        Play? play = _playRepository.GetPlay("moliere");

        if (play is null)
        {
            return NotFound("Pièce introuvable.");
        }

        return Ok(play);
    }

    [HttpGet("{slug}")]
    public ActionResult<Play> GetBySlug(string slug)
    {
        Play? play = _playRepository.GetPlay(slug);

        if (play is null)
        {
            return NotFound($"Pièce '{slug}' introuvable.");
        }

        return Ok(play);
    }
}