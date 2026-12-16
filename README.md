# Battleship 2.0

Online-Strategiespiel auf Basis von Schiffe versenken, erweitert um Energie, Fähigkeiten, Wetter und Minen. Gespielt wird gegen eine KI oder online gegen andere Spieler.

**[▶ Jetzt spielen](https://trenied-12.github.io/Battleship/)** · React · TypeScript · Firebase · Juli 2026 · mit Claude Code entwickelt

## Funktionen

- **KI-Gegner** in drei Stufen (Jagen und Zielen mit Wahrscheinlichkeitsdichte)
- **Taktik:** Energie pro Zug, Fähigkeiten wie Radar, Torpedo, Artillerie und Aufklärer, Minen und Wetter
- **Online-Multiplayer** in Echtzeit über Firebase
- **Konten, ELO-Wertung und Ranglisten**, Achievements und Seasons
- **Replays** jeder Partie
- Animationen und Sound

## Architektur

Der Spielkern (`src/game/engine`) ist eine reine, deterministische Funktion ohne Abhängigkeiten zu React oder Firebase:

```ts
applyAction(state: GameState, action: GameAction): ActionResult
```

Zufall kommt aus einem gesäten Zufallsgenerator, dessen Zustand Teil des Spielstands ist. Dadurch sind Multiplayer, Replays und Statistik kein eigenes System: Beide Clients spielen dasselbe Aktions-Log durch dieselbe Engine und landen zwangsläufig im selben Zustand. Ein Replay ist einfach dieses Log.

Mehr dazu: [Architektur](docs/ARCHITECTURE.md) · [Datenmodell](docs/DATA-MODEL.md) · [Entscheidungen](docs/DECISIONS.md) · [Roadmap](docs/ROADMAP.md)

## Technik

React 19 · TypeScript · Vite · Zustand · Tailwind CSS · Framer Motion · Firebase (Auth, Firestore) · Vitest · Deployment über GitHub Actions auf GitHub Pages

```bash
npm install
npm run dev     # Entwicklungsserver
npm test        # Tests
```
