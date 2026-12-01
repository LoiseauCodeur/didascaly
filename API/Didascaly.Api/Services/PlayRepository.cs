using System;
using System.Collections.Generic;
using System.IO;
using System.Text.Json;
using Didascaly.Core.Interfaces;
using Didascaly.Core.Models;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Didascaly.Api.Services;

public class PlayRepository : IPlayRepository
{
    private const string DefaultSlug = "moliere";

    private readonly Dictionary<string, Play> _playsBySlug = new Dictionary<string, Play>(StringComparer.OrdinalIgnoreCase);
    private readonly List<PlaySummary> _summaries = new List<PlaySummary>();

    public PlayRepository(IHostEnvironment hostEnvironment, ILogger<PlayRepository> logger)
    {
        string? filePath = ResolveDataFilePath(hostEnvironment.ContentRootPath, "Le_Malade_Imaginaire.json");

        if (filePath is null)
        {
            logger.LogWarning("Play data file 'Le_Malade_Imaginaire.json' could not be found.");
            return;
        }

        string json = File.ReadAllText(filePath);
        JsonSerializerOptions serializerOptions = new JsonSerializerOptions
        {
            PropertyNameCaseInsensitive = true
        };

        Play? play = JsonSerializer.Deserialize<Play>(json, serializerOptions);
        if (play is null)
        {
            logger.LogWarning("Failed to deserialize play data from '{FilePath}'.", filePath);
            return;
        }

        _playsBySlug[DefaultSlug] = play;
        if (!string.IsNullOrWhiteSpace(play.Metadata.Title))
        {
            _playsBySlug[play.Metadata.Title] = play;
        }

        _summaries.Add(new PlaySummary
        {
            Slug = DefaultSlug,
            Title = play.Metadata.Title,
            Subtitle = play.Metadata.Subtitle,
            Author = play.Metadata.Author,
            Year = play.Metadata.Year,
            CharacterCount = play.Characters.Count,
            LineCount = play.Script.Count
        });

        logger.LogInformation(
            "Loaded play '{Title}' ({LineCount} script items, {CharacterCount} characters).",
            play.Metadata.Title,
            play.Script.Count,
            play.Characters.Count);
    }

    public Play? GetPlay(string titleOrSlug)
    {
        if (string.IsNullOrWhiteSpace(titleOrSlug))
        {
            return _playsBySlug.TryGetValue(DefaultSlug, out Play? defaultPlay) ? defaultPlay : null;
        }

        if (_playsBySlug.TryGetValue(titleOrSlug.Trim(), out Play? matchedPlay))
        {
            return matchedPlay;
        }

        return _playsBySlug.TryGetValue(DefaultSlug, out Play? fallbackPlay) ? fallbackPlay : null;
    }

    public IReadOnlyList<PlaySummary> GetAvailablePlays()
    {
        return _summaries;
    }

    private static string? ResolveDataFilePath(string contentRootPath, string fileName)
    {
        string[] candidatePaths =
        {
            Path.Combine(contentRootPath, "Data", fileName),
            Path.Combine(Directory.GetCurrentDirectory(), "Data", fileName),
            Path.Combine(AppContext.BaseDirectory, "Data", fileName)
        };

        foreach (string candidatePath in candidatePaths)
        {
            if (File.Exists(candidatePath))
            {
                return candidatePath;
            }
        }

        return null;
    }
}