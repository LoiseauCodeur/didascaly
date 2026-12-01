using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using Didascaly.Api.Services;
using Didascaly.Core.Interfaces;
using Didascaly.Core.Models;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace Didascaly.Api.Hubs;

public class TheaterHub : Hub
{
    private readonly IRoomManager _roomManager;
    private readonly IPlayRepository _playRepository;
    private readonly IServiceScopeFactory _serviceScopeFactory;
    private readonly ILogger<TheaterHub> _logger;

    public TheaterHub(
        IRoomManager roomManager,
        IPlayRepository playRepository,
        IServiceScopeFactory serviceScopeFactory,
        ILogger<TheaterHub> logger)
    {
        _roomManager = roomManager;
        _playRepository = playRepository;
        _serviceScopeFactory = serviceScopeFactory;
        _logger = logger;
    }

    public async Task<RoomStateSnapshot> JoinRoom(
        string roomId,
        string? playerName = null,
        string? preferredPlaySlug = null)
    {
        string normalizedRoomId = NormalizeRoomId(roomId);
        string? validInitialSlug = ResolveValidPlaySlug(preferredPlaySlug);
        string effectiveSlug = validInitialSlug ?? _roomManager.GetRoomPlaySlug(normalizedRoomId);
        int totalLines = GetPlayLineCount(effectiveSlug);

        await Groups.AddToGroupAsync(Context.ConnectionId, normalizedRoomId);

        RoomStateSnapshot snapshot = _roomManager.JoinRoom(
            normalizedRoomId,
            Context.ConnectionId,
            playerName ?? string.Empty,
            totalLines,
            validInitialSlug);

        // Recompute line count if room already existed with another play
        int actualTotalLines = GetPlayLineCount(snapshot.PlaySlug);
        if (actualTotalLines != snapshot.TotalLines)
        {
            snapshot = _roomManager.GetRoomState(normalizedRoomId, actualTotalLines);
        }

        await Clients.Caller.SendAsync("ReceiveLineUpdate", snapshot.CurrentLineIndex);
        await Clients.Caller.SendAsync("ReceiveRolesUpdate", snapshot.TakenRoles);
        await Clients.Group(normalizedRoomId).SendAsync("ReceiveRoomState", snapshot);

        return snapshot;
    }

    public async Task<RoomStateSnapshot?> SelectPlay(string roomId, string playSlug)
    {
        string normalizedRoomId = NormalizeRoomId(roomId);
        string? validSlug = ResolveValidPlaySlug(playSlug);
        if (validSlug is null)
        {
            return null;
        }

        int totalLines = GetPlayLineCount(validSlug);
        RoomStateSnapshot snapshot = _roomManager.SelectPlay(normalizedRoomId, validSlug, totalLines);

        await Clients.Group(normalizedRoomId).SendAsync("ReceivePlayChanged", snapshot.PlaySlug);
        await Clients.Group(normalizedRoomId).SendAsync("ReceiveRolesUpdate", snapshot.TakenRoles);
        await Clients.Group(normalizedRoomId).SendAsync("ReceiveLineUpdate", snapshot.CurrentLineIndex);
        await Clients.Group(normalizedRoomId).SendAsync("ReceiveRoomState", snapshot);

        await PersistProgressSafelyAsync(snapshot);
        return snapshot;
    }

    public async Task<bool> NextLine(string roomId, int? expectedIndex = null)
    {
        string normalizedRoomId = NormalizeRoomId(roomId);
        int totalLines = GetRoomPlayLineCount(normalizedRoomId);
        int targetExpectedIndex = expectedIndex ?? _roomManager.GetCurrentLine(normalizedRoomId);

        LineTransitionResult result = _roomManager.AdvanceLine(
            normalizedRoomId,
            targetExpectedIndex,
            totalLines);

        if (!result.Changed)
        {
            await Clients.Caller.SendAsync("ReceiveLineUpdate", result.CurrentLineIndex);
            await Clients.Caller.SendAsync("ReceiveRoomState", result.Snapshot);
            return false;
        }

        await Clients.Group(normalizedRoomId).SendAsync("ReceiveLineUpdate", result.CurrentLineIndex);
        await Clients.Group(normalizedRoomId).SendAsync("ReceiveRoomState", result.Snapshot);

        await PersistProgressSafelyAsync(result.Snapshot);
        return true;
    }

    public async Task<bool> PreviousLine(string roomId, int? expectedIndex = null)
    {
        string normalizedRoomId = NormalizeRoomId(roomId);
        int totalLines = GetRoomPlayLineCount(normalizedRoomId);
        int targetExpectedIndex = expectedIndex ?? _roomManager.GetCurrentLine(normalizedRoomId);

        LineTransitionResult result = _roomManager.PreviousLine(
            normalizedRoomId,
            targetExpectedIndex,
            totalLines);

        if (!result.Changed)
        {
            return false;
        }

        await Clients.Group(normalizedRoomId).SendAsync("ReceiveLineUpdate", result.CurrentLineIndex);
        await Clients.Group(normalizedRoomId).SendAsync("ReceiveRoomState", result.Snapshot);

        await PersistProgressSafelyAsync(result.Snapshot);
        return true;
    }

    public async Task<RoomStateSnapshot> JumpToLine(string roomId, int targetLineIndex)
    {
        string normalizedRoomId = NormalizeRoomId(roomId);
        int totalLines = GetRoomPlayLineCount(normalizedRoomId);

        LineTransitionResult result = _roomManager.JumpToLine(
            normalizedRoomId,
            targetLineIndex,
            totalLines);

        await Clients.Group(normalizedRoomId).SendAsync("ReceiveLineUpdate", result.CurrentLineIndex);
        await Clients.Group(normalizedRoomId).SendAsync("ReceiveRoomState", result.Snapshot);

        await PersistProgressSafelyAsync(result.Snapshot);
        return result.Snapshot;
    }

    public async Task<RoomStateSnapshot> ResetRoom(string roomId)
    {
        string normalizedRoomId = NormalizeRoomId(roomId);
        int totalLines = GetRoomPlayLineCount(normalizedRoomId);

        RoomStateSnapshot snapshot = _roomManager.ResetRoom(normalizedRoomId, totalLines);

        await Clients.Group(normalizedRoomId).SendAsync("ReceiveLineUpdate", snapshot.CurrentLineIndex);
        await Clients.Group(normalizedRoomId).SendAsync("ReceiveRoomState", snapshot);

        await PersistProgressSafelyAsync(snapshot);
        return snapshot;
    }

    public async Task<bool> ChooseRole(string roomId, string characterName, string? playerName = null)
    {
        string normalizedRoomId = NormalizeRoomId(roomId);
        int totalLines = GetRoomPlayLineCount(normalizedRoomId);

        bool success = _roomManager.TakeRole(
            normalizedRoomId,
            Context.ConnectionId,
            characterName,
            playerName ?? string.Empty);

        RoomStateSnapshot snapshot = _roomManager.GetRoomState(normalizedRoomId, totalLines);

        if (success)
        {
            await Clients.Group(normalizedRoomId).SendAsync("ReceiveRolesUpdate", snapshot.TakenRoles);
            await Clients.Group(normalizedRoomId).SendAsync("ReceiveRoomState", snapshot);
            await PersistProgressSafelyAsync(snapshot);
        }
        else
        {
            await Clients.Caller.SendAsync("ReceiveRolesUpdate", snapshot.TakenRoles);
            await Clients.Caller.SendAsync("ReceiveRoomState", snapshot);
        }

        return success;
    }

    public async Task ReleaseRole(string roomId)
    {
        string normalizedRoomId = NormalizeRoomId(roomId);
        int totalLines = GetRoomPlayLineCount(normalizedRoomId);

        bool released = _roomManager.ReleaseRole(normalizedRoomId, Context.ConnectionId);
        if (released)
        {
            RoomStateSnapshot snapshot = _roomManager.GetRoomState(normalizedRoomId, totalLines);
            await Clients.Group(normalizedRoomId).SendAsync("ReceiveRolesUpdate", snapshot.TakenRoles);
            await Clients.Group(normalizedRoomId).SendAsync("ReceiveRoomState", snapshot);
        }
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        IReadOnlyList<DisconnectRoomUpdate> updates = _roomManager.HandleDisconnect(Context.ConnectionId);

        foreach (DisconnectRoomUpdate update in updates)
        {
            await Clients.Group(update.RoomId).SendAsync("ReceiveRolesUpdate", update.Snapshot.TakenRoles);
            await Clients.Group(update.RoomId).SendAsync("ReceiveRoomState", update.Snapshot);
        }

        await base.OnDisconnectedAsync(exception);
    }

    private string? ResolveValidPlaySlug(string? requestedSlug)
    {
        if (string.IsNullOrWhiteSpace(requestedSlug))
        {
            return null;
        }

        Play? matched = _playRepository.GetPlay(requestedSlug);
        if (matched is null)
        {
            return null;
        }

        IReadOnlyList<PlaySummary> catalog = _playRepository.GetAvailablePlays();
        foreach (PlaySummary summary in catalog)
        {
            if (string.Equals(summary.Title, matched.Metadata.Title, StringComparison.OrdinalIgnoreCase))
            {
                return summary.Slug;
            }
        }

        return requestedSlug.Trim().ToLowerInvariant();
    }

    private int GetPlayLineCount(string playSlug)
    {
        Play? play = _playRepository.GetPlay(playSlug);
        return play?.Script.Count ?? 0;
    }

    private int GetRoomPlayLineCount(string normalizedRoomId)
    {
        string playSlug = _roomManager.GetRoomPlaySlug(normalizedRoomId);
        return GetPlayLineCount(playSlug);
    }

    private string GetPlayTitle(string playSlug)
    {
        Play? play = _playRepository.GetPlay(playSlug);
        return play?.Metadata.Title ?? "Pièce inconnue";
    }

    private async Task PersistProgressSafelyAsync(RoomStateSnapshot snapshot)
    {
        try
        {
            using IServiceScope scope = _serviceScopeFactory.CreateScope();
            IRehearsalSessionRepository repository =
                scope.ServiceProvider.GetRequiredService<IRehearsalSessionRepository>();

            await repository.UpsertProgressAsync(
                snapshot.RoomId,
                GetPlayTitle(snapshot.PlaySlug),
                snapshot.CurrentLineIndex,
                snapshot.TotalLines,
                snapshot.RoleOwners);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Could not persist rehearsal progress for room '{RoomId}'.", snapshot.RoomId);
        }
    }

    private static string NormalizeRoomId(string roomId)
    {
        return string.IsNullOrWhiteSpace(roomId)
            ? "SALLE_MOLIERE"
            : roomId.Trim().ToUpperInvariant();
    }
}