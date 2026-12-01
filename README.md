# 🎭 Didascaly

Plateforme numérique de répétition théâtrale synchronisée en temps réel (multijoueur + bot vocal IA).

## Architecture

- **`API/` (.NET 8 — ASP.NET Core Web API + SignalR + EF Core)**
  - `Didascaly.Core` : Modèles fortement typés (`Play`, `PlaySummary`, `ScriptItem`, `RoomStateSnapshot`, `ActiveRoomSummary`, `RehearsalSession`) et interfaces (`IPlayRepository`, `IRoomManager`, `IRehearsalSessionRepository`).
  - `Didascaly.Infrastructure` : Persistance PostgreSQL via Entity Framework Core (`DidascalyDbContext`, `EfRehearsalSessionRepository`) avec repli automatique en mémoire si PostgreSQL est arrêté en développement local.
  - `Didascaly.Api` : Chargement dynamique du répertoire JSON dans `Data/` (**9 pièces du patrimoine français** : *Le Malade Imaginaire*, *L'Avare*, *Les Fourberies de Scapin*, *Le Misanthrope*, *Phèdre*, *Le Cid*, *Le Jeu de l'amour et du hasard*, *Il faut qu'une porte soit ouverte ou fermée*, *Cyrano de Bergerac*), endpoints REST (`/api/health`, `/api/play`, `/api/play/{slug}`, `/api/rooms`, `/api/sessions`) et Hub SignalR temps réel (`/hubs/theater`) avec concurrence optimiste (`expectedIndex`), changement de pièce synchronisé (`SelectPlay`), saut direct d'acte/scène (`JumpToLine`) et libération automatique des rôles à la déconnexion.
  - `Didascaly.Tests` : Suite de tests unitaires xUnit.
- **`scripts/import_dracor_plays.py`** : Script Python permettant d'importer de nouvelles pièces françaises (TEI-XML FreDraCor / Théâtre Classique) au format JSON Didascaly.
- **`IA/` (Python / FastAPI)**
  - Synthèse vocale expressive **XTTS-v2** (`GET/POST /synthesize`) avec cache disque WAV.
  - Reconnaissance vocale **faster-whisper** (`POST /transcribe`) avec calcul de correspondance textuelle français.
  - Endpoint de santé `GET /health` et CORS activé pour le web et le mobile.
- **`HMI/mobile/` (React Native / Expo — Web, iOS, Android)**
  - Lobby avec auto-détection d'hôte, **découverte des salons ouverts en direct**, **catalogue filtrable des pièces**, et état en direct des services API/IA.
  - Casting temps réel avec noms des comédiens, recherche de personnage, changement de pièce synchronisé et mode spectateur.
  - Scène de répétition avec contexte (réplique précédente / courante / souffleur suivant), **navigation directe par Acte/Scène (`📖 Scènes`)**, réglage de taille de texte (`Aa`), Push-to-Talk Whisper, bouton manuel de secours, voix Bot (XTTS-v2 avec repli voix navigateur sur le web), navigation Précédent / Recommencer.

## Démarrage rapide

### 1. Lancer la stack complète avec Docker Compose

```bash
docker compose up --build
```

Services exposés :
- **API .NET & Swagger** : `http://localhost:5000/swagger`
- **Micro-service IA** : `http://localhost:8000/health`
- **PostgreSQL** : `localhost:5432`

### 2. Lancer l'application Frontend (Mobile & Web)

```bash
cd HMI/mobile
npm install
npm run web    # ou `npm start` pour Expo Go sur téléphone
```

> Sur mobile (Expo Go), configure l'IP locale de ton PC dans la section « Serveur » du lobby si elle n'est pas détectée automatiquement.

### 3. Exécuter les tests

```bash
# Tests .NET (API, RoomManager, Persistance)
dotnet test API/Didascaly.slnx

# Tests Python (helpers IA)
python3 -m unittest discover -s IA -v
```
