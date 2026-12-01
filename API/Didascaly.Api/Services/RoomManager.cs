using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;

namespace Didascaly.Api.Services;

public class RoomManager
{
    private readonly ConcurrentDictionary<string, int> _roomStates = new ConcurrentDictionary<string, int>();
    
    // NOUVEAU : Dictionnaire pour stocker les rôles déjà pris (RoomId -> Liste de personnages)
    private readonly ConcurrentDictionary<string, HashSet<string>> _takenRoles = new ConcurrentDictionary<string, HashSet<string>>();

    public int GetCurrentLine(string roomId)
    {
        int currentLine;
        bool exists = _roomStates.TryGetValue(roomId, out currentLine);
        return exists ? currentLine : 0;
    }

    public int AdvanceLine(string roomId)
    {
        return _roomStates.AddOrUpdate(roomId, 1, (string key, int oldValue) => oldValue + 1);
    }

    // NOUVEAU : Tente de réserver un rôle. Retourne 'true' si succès, 'false' si déjà pris.
    public bool TakeRole(string roomId, string characterName)
    {
        HashSet<string> roles = _takenRoles.GetOrAdd(roomId, new HashSet<string>());
        lock (roles)
        {
            return roles.Add(characterName); 
        }
    }

    // NOUVEAU : Récupère la liste des rôles indisponibles
    public List<string> GetTakenRoles(string roomId)
    {
        HashSet<string> roles;
        bool exists = _takenRoles.TryGetValue(roomId, out roles);
        
        if (exists)
        {
            lock (roles)
            {
                return roles.ToList();
            }
        }
        return new List<string>();
    }
}