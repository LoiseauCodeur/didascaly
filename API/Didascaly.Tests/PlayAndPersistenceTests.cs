using System;
using System.Collections.Generic;
using System.IO;
using System.Threading.Tasks;
using Didascaly.Api.Services;
using Didascaly.Core.Models;
using Didascaly.Infrastructure.Data;
using Didascaly.Infrastructure.Repositories;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace Didascaly.Tests;

public class PlayAndPersistenceTests
{
    private sealed class TestHostEnvironment : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = Environments.Development;
        public string ApplicationName { get; set; } = "Didascaly.Tests";
        public string ContentRootPath { get; set; } = AppContext.BaseDirectory;
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }

    [Fact]
    public void PlayRepository_LoadsLeMaladeImaginaire()
    {
        string apiRoot = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", "Didascaly.Api"));
        TestHostEnvironment env = new TestHostEnvironment { ContentRootPath = apiRoot };
        PlayRepository repository = new PlayRepository(env, NullLogger<PlayRepository>.Instance);

        Play? play = repository.GetPlay("moliere");

        Assert.NotNull(play);
        Assert.Equal("Le Malade Imaginaire", play.Metadata.Title);
        Assert.NotEmpty(play.Characters);
        Assert.NotEmpty(play.Script);
        Assert.Single(repository.GetAvailablePlays());
    }

    [Fact]
    public async Task EfRehearsalSessionRepository_UpsertsAndCompletesSession()
    {
        DbContextOptions<DidascalyDbContext> options = new DbContextOptionsBuilder<DidascalyDbContext>()
            .UseInMemoryDatabase($"DidascalyTestDb_{Guid.NewGuid()}")
            .Options;

        await using DidascalyDbContext dbContext = new DidascalyDbContext(options);
        EfRehearsalSessionRepository repository = new EfRehearsalSessionRepository(dbContext);

        Dictionary<string, string> roles = new Dictionary<string, string>
        {
            ["ARGAN"] = "Alice"
        };

        await repository.UpsertProgressAsync("SALLE_TEST", "Le Malade Imaginaire", 3, 10, roles);
        await repository.UpsertProgressAsync("SALLE_TEST", "Le Malade Imaginaire", 10, 10, roles);

        IReadOnlyList<RehearsalSession> sessions = await repository.GetRecentSessionsAsync();
        Assert.Single(sessions);
        Assert.Equal("SALLE_TEST", sessions[0].RoomId);
        Assert.Equal(10, sessions[0].CurrentLineIndex);
        Assert.NotNull(sessions[0].CompletedAtUtc);
    }
}
