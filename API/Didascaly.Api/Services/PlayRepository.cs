using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
using Didascaly.Core.Interfaces;
using Didascaly.Core.Models;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Didascaly.Api.Services;

public class PlayRepository : IPlayRepository
{
    public const string DefaultPlaySlug = "le-malade-imaginaire";

    private readonly Dictionary<string, Play> _playsByKey =
        new Dictionary<string, Play>(StringComparer.OrdinalIgnoreCase);

    private readonly List<PlaySummary> _summaries = new List<PlaySummary>();

    public PlayRepository(IHostEnvironment hostEnvironment, ILogger<PlayRepository> logger)
    {
        string? dataDirectory = ResolveDataDirectory(hostEnvironment.ContentRootPath);

        if (dataDirectory is null)
        {
            logger.LogWarning("Play Data directory could not be found.");
            return;
        }

        JsonSerializerOptions serializerOptions = new JsonSerializerOptions
        {
            PropertyNameCaseInsensitive = true
        };

        string[] jsonFiles = Directory.GetFiles(dataDirectory, "*.json", SearchOption.TopDirectoryOnly)
            .OrderBy(path => path, StringComparer.OrdinalIgnoreCase)
            .ToArray();

        foreach (string filePath in jsonFiles)
        {
            try
            {
                string json = File.ReadAllText(filePath);
                Play? play = JsonSerializer.Deserialize<Play>(json, serializerOptions);
                if (play is null || play.Script.Count == 0)
                {
                    logger.LogWarning("Skipped empty or invalid play file '{FilePath}'.", filePath);
                    continue;
                }

                string fileNameWithoutExt = Path.GetFileNameWithoutExtension(filePath);
                string slug = ToSlug(fileNameWithoutExt);

                _playsByKey[slug] = play;
                if (!string.IsNullOrWhiteSpace(play.Metadata.Title))
                {
                    _playsByKey[play.Metadata.Title] = play;
                }

                // Preserve legacy "moliere" alias for Le Malade Imaginaire
                if (string.Equals(slug, DefaultPlaySlug, StringComparison.OrdinalIgnoreCase))
                {
                    _playsByKey["moliere"] = play;
                }

                int sceneCount = play.Script.Count(item =>
                    string.Equals(item.Type, "header", StringComparison.OrdinalIgnoreCase));

                _summaries.Add(new PlaySummary
                {
                    Slug = slug,
                    Title = play.Metadata.Title,
                    Subtitle = play.Metadata.Subtitle,
                    Author = play.Metadata.Author,
                    Year = play.Metadata.Year,
                    CharacterCount = play.Characters.Count,
                    LineCount = play.Script.Count,
                    SceneCount = sceneCount
                });
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Failed to load play from '{FilePath}'.", filePath);
            }
        }

        _summaries.Sort((PlaySummary a, PlaySummary b) =>
        {
            bool aDefault = string.Equals(a.Slug, DefaultPlaySlug, StringComparison.OrdinalIgnoreCase);
            bool bDefault = string.Equals(b.Slug, DefaultPlaySlug, StringComparison.OrdinalIgnoreCase);
            if (aDefault != bDefault)
            {
                return aDefault ? -1 : 1;
            }
            return string.Compare(a.Title, b.Title, StringComparison.OrdinalIgnoreCase);
        });

        logger.LogInformation("Loaded {PlayCount} plays from '{DataDirectory}'.", _summaries.Count, dataDirectory);
    }

    public Play? GetPlay(string titleOrSlug)
    {
        if (string.IsNullOrWhiteSpace(titleOrSlug))
        {
            return _playsByKey.TryGetValue(DefaultPlaySlug, out Play? defaultPlay) ? defaultPlay : null;
        }

        string trimmed = titleOrSlug.Trim();
        if (_playsByKey.TryGetValue(trimmed, out Play? exactMatch))
        {
            return exactMatch;
        }

        string slugified = ToSlug(trimmed);
        if (_playsByKey.TryGetValue(slugified, out Play? slugMatch))
        {
            return slugMatch;
        }

        return null;
    }

    public IReadOnlyList<PlaySummary> GetAvailablePlays()
    {
        return _summaries;
    }

    private static string? ResolveDataDirectory(string contentRootPath)
    {
        string[] candidateDirs =
        {
            Path.Combine(contentRootPath, "Data"),
            Path.Combine(Directory.GetCurrentDirectory(), "Data"),
            Path.Combine(AppContext.BaseDirectory, "Data")
        };

        foreach (string candidateDir in candidateDirs)
        {
            if (Directory.Exists(candidateDir) && Directory.GetFiles(candidateDir, "*.json").Length > 0)
            {
                return candidateDir;
            }
        }

        return null;
    }

    private static string ToSlug(string input)
    {
        string normalized = input.Normalize(NormalizationForm.FormD);
        StringBuilder sb = new StringBuilder(normalized.Length);
        bool previousDash = false;

        foreach (char ch in normalized)
        {
            UnicodeCategory category = CharUnicodeInfo.GetUnicodeCategory(ch);
            if (category == UnicodeCategory.NonSpacingMark)
            {
                continue;
            }

            if (char.IsLetterOrDigit(ch))
            {
                sb.Append(char.ToLowerInvariant(ch));
                previousDash = false;
            }
            else if (!previousDash && sb.Length > 0)
            {
                sb.Append('-');
                previousDash = true;
            }
        }

        return sb.ToString().Trim('-');
    }
}