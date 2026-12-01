using System;
using Didascaly.Api.Hubs;
using Didascaly.Api.Services;
using Didascaly.Core.Interfaces;
using Didascaly.Infrastructure.Data;
using Didascaly.Infrastructure.Repositories;
using Microsoft.AspNetCore.Builder;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Npgsql;

WebApplicationBuilder builder = WebApplication.CreateBuilder(args);

builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();
builder.Services.AddSignalR();

builder.Services.AddSingleton<IPlayRepository, PlayRepository>();
builder.Services.AddSingleton<IRoomManager, RoomManager>();
builder.Services.AddScoped<IRehearsalSessionRepository, EfRehearsalSessionRepository>();

string? postgresConnectionString = builder.Configuration.GetConnectionString("DefaultConnection");
bool usePostgres = CanConnectToPostgres(postgresConnectionString);

if (usePostgres && !string.IsNullOrWhiteSpace(postgresConnectionString))
{
    builder.Services.AddDbContext<DidascalyDbContext>(options =>
        options.UseNpgsql(postgresConnectionString));
}
else
{
    builder.Services.AddDbContext<DidascalyDbContext>(options =>
        options.UseInMemoryDatabase("DidascalyDevFallback"));
}

builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowMobileApp", policy =>
    {
        policy.AllowAnyHeader()
              .AllowAnyMethod()
              .SetIsOriginAllowed((string host) => true)
              .AllowCredentials();
    });
});

WebApplication app = builder.Build();

using (IServiceScope scope = app.Services.CreateScope())
{
    ILogger<Program> startupLogger = scope.ServiceProvider.GetRequiredService<ILogger<Program>>();
    DidascalyDbContext dbContext = scope.ServiceProvider.GetRequiredService<DidascalyDbContext>();

    dbContext.Database.EnsureCreated();
    startupLogger.LogInformation(
        "Database initialized using provider: {Provider}.",
        usePostgres ? "PostgreSQL" : "InMemory (fallback)");
}

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseCors("AllowMobileApp");
app.UseAuthorization();
app.MapControllers();
app.MapHub<TheaterHub>("/hubs/theater");

app.Run();

static bool CanConnectToPostgres(string? connectionString)
{
    if (string.IsNullOrWhiteSpace(connectionString))
    {
        return false;
    }

    try
    {
        NpgsqlConnectionStringBuilder csBuilder = new NpgsqlConnectionStringBuilder(connectionString)
        {
            Timeout = 2
        };

        using NpgsqlConnection connection = new NpgsqlConnection(csBuilder.ConnectionString);
        connection.Open();
        return true;
    }
    catch
    {
        return false;
    }
}

public partial class Program
{
}