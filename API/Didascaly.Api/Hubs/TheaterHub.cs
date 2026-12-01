using System.Threading.Tasks;
using System.Collections.Generic;
using Microsoft.AspNetCore.SignalR;
using Didascaly.Api.Services;

namespace Didascaly.Api.Hubs;

public class TheaterHub : Hub
{
    private readonly RoomManager _roomManager;

    public TheaterHub(RoomManager roomManager)
    {
        _roomManager = roomManager;
    }

    public async Task JoinRoom(string roomId)
    {
        await Groups.AddToGroupAsync(Context.ConnectionId, roomId);
        
        int currentLine = _roomManager.GetCurrentLine(roomId);
        await Clients.Caller.SendAsync("ReceiveLineUpdate", currentLine);
        
        // NOUVEAU : Quand un joueur arrive, on lui donne la liste des rôles déjà pris
        List<string> takenRoles = _roomManager.GetTakenRoles(roomId);
        await Clients.Caller.SendAsync("ReceiveRolesUpdate", takenRoles);
    }

    public async Task NextLine(string roomId)
    {
        int newLineIndex = _roomManager.AdvanceLine(roomId);
        await Clients.Group(roomId).SendAsync("ReceiveLineUpdate", newLineIndex);
    }

    // NOUVEAU : Fonction appelée par le téléphone quand on clique sur un personnage
    public async Task ChooseRole(string roomId, string characterName)
    {
        bool success = _roomManager.TakeRole(roomId, characterName);
        
        if (success)
        {
            // Si le rôle a été pris avec succès, on diffuse la nouvelle liste à TOUTE LA SALLE
            List<string> takenRoles = _roomManager.GetTakenRoles(roomId);
            await Clients.Group(roomId).SendAsync("ReceiveRolesUpdate", takenRoles);
        }
    }
}