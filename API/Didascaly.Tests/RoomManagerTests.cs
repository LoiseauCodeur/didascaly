using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Didascaly.Api.Services;
using Didascaly.Core.Models;
using Xunit;

namespace Didascaly.Tests;

public class RoomManagerTests
{
    [Fact]
    public async Task AdvanceLine_ConcurrentCallsWithSameExpectedIndex_OnlyAdvancesOnce()
    {
        RoomManager manager = new RoomManager();
        string roomId = "SALLE_CONCURRENCE";
        int totalLines = 20;

        Task<LineTransitionResult>[] tasks = Enumerable.Range(0, 16)
            .Select(_ => Task.Run(() => manager.AdvanceLine(roomId, expectedIndex: 0, totalLines)))
            .ToArray();

        LineTransitionResult[] results = await Task.WhenAll(tasks);

        int changedCount = results.Count(result => result.Changed);
        Assert.Equal(1, changedCount);
        Assert.Equal(1, manager.GetCurrentLine(roomId));
    }

    [Fact]
    public void AdvanceLine_DoesNotExceedTotalLines()
    {
        RoomManager manager = new RoomManager();
        string roomId = "SALLE_BORNES";
        int totalLines = 2;

        LineTransitionResult first = manager.AdvanceLine(roomId, expectedIndex: 0, totalLines);
        LineTransitionResult second = manager.AdvanceLine(roomId, expectedIndex: 1, totalLines);
        LineTransitionResult third = manager.AdvanceLine(roomId, expectedIndex: 2, totalLines);

        Assert.True(first.Changed);
        Assert.Equal(1, first.CurrentLineIndex);
        Assert.True(second.Changed);
        Assert.Equal(2, second.CurrentLineIndex);
        Assert.True(second.Snapshot.IsCompleted);
        Assert.False(third.Changed);
        Assert.Equal(2, third.CurrentLineIndex);
    }

    [Fact]
    public void PreviousLine_And_ResetRoom_WorkAsExpected()
    {
        RoomManager manager = new RoomManager();
        string roomId = "SALLE_NAV";

        manager.AdvanceLine(roomId, 0, 10);
        manager.AdvanceLine(roomId, 1, 10);

        LineTransitionResult back = manager.PreviousLine(roomId, expectedIndex: 2, totalLines: 10);
        Assert.True(back.Changed);
        Assert.Equal(1, back.CurrentLineIndex);

        LineTransitionResult staleBack = manager.PreviousLine(roomId, expectedIndex: 2, totalLines: 10);
        Assert.False(staleBack.Changed);

        RoomStateSnapshot reset = manager.ResetRoom(roomId, 10);
        Assert.Equal(0, reset.CurrentLineIndex);
    }

    [Fact]
    public void TakeRole_PreventsDuplicate_AllowsSwitch_AndFreesOnDisconnect()
    {
        RoomManager manager = new RoomManager();
        string roomId = "SALLE_CASTING";

        manager.JoinRoom(roomId, "conn-1", "Alice", 10);
        manager.JoinRoom(roomId, "conn-2", "Bob", 10);

        bool aliceTakesArgan = manager.TakeRole(roomId, "conn-1", "ARGAN", "Alice");
        bool bobTakesArgan = manager.TakeRole(roomId, "conn-2", "ARGAN", "Bob");
        bool aliceSwitchesToToinette = manager.TakeRole(roomId, "conn-1", "TOINETTE", "Alice");
        bool bobTakesArganAfterSwitch = manager.TakeRole(roomId, "conn-2", "ARGAN", "Bob");

        Assert.True(aliceTakesArgan);
        Assert.False(bobTakesArgan);
        Assert.True(aliceSwitchesToToinette);
        Assert.True(bobTakesArganAfterSwitch);

        IReadOnlyList<DisconnectRoomUpdate> disconnectUpdates = manager.HandleDisconnect("conn-1");
        Assert.Single(disconnectUpdates);
        Assert.DoesNotContain("TOINETTE", disconnectUpdates[0].Snapshot.TakenRoles);
        Assert.Contains("ARGAN", disconnectUpdates[0].Snapshot.TakenRoles);
        Assert.Equal(1, disconnectUpdates[0].Snapshot.ConnectedCount);
    }

    [Fact]
    public void SelectPlay_JumpToLine_And_GetActiveRooms_WorkCorrectly()
    {
        RoomManager manager = new RoomManager();
        string roomId = "SALLE_CATALOG";

        RoomStateSnapshot joined = manager.JoinRoom(roomId, "conn-1", "Claire", 268, "phedre");
        RoomStateSnapshot secondJoined = manager.JoinRoom(roomId, "conn-2", "Marc", 990, "l-avare");
        Assert.Equal("phedre", joined.PlaySlug);
        Assert.Equal("phedre", secondJoined.PlaySlug);
        Assert.Equal(268, secondJoined.TotalLines);
        Assert.Single(manager.GetActiveRooms());
        manager.HandleDisconnect("conn-2");

        manager.TakeRole(roomId, "conn-1", "PHÈDRE", "Claire");
        LineTransitionResult jumped = manager.JumpToLine(roomId, 42, 268);
        Assert.True(jumped.Changed);
        Assert.Equal(42, jumped.CurrentLineIndex);

        RoomStateSnapshot switched = manager.SelectPlay(roomId, "cyrano-de-bergerac", 2218);
        Assert.Equal("cyrano-de-bergerac", switched.PlaySlug);
        Assert.Equal(0, switched.CurrentLineIndex);
        Assert.Empty(switched.TakenRoles);

        manager.HandleDisconnect("conn-1");
        Assert.Empty(manager.GetActiveRooms());
    }
}
