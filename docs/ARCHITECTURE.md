# Battleship 2.0 — Architektur

> Ziel: Kein Prototyp, sondern ein wartbares Online-Strategiespiel, das über Jahre
> mit Seasons, Fähigkeiten und Modi erweitert werden kann.

---

## 1. Leitprinzip: Der Kern kennt weder React noch Firebase

Die wichtigste Entscheidung des gesamten Projekts.

```
┌──────────────────────────────────────────────────────────────┐
│  UI-Schicht        React 19 · Framer Motion · Tailwind       │
│  (features/)       kennt Engine, kennt Firebase NICHT        │
├──────────────────────────────────────────────────────────────┤
│  State-Schicht     Zustand-Stores (stores/)                  │
│  Orchestriert Engine ⇄ Services, hält keine Spiellogik       │
├──────────────────────────────────────────────────────────────┤
│  Domänen-Kern      src/game/engine  ·  src/game/content      │
│  REIN. Deterministisch. Null Abhängigkeiten. Testbar.        │
├──────────────────────────────────────────────────────────────┤
│  Service-Schicht   services/firebase — Auth, Firestore       │
│  Austauschbar hinter Interfaces (Repository-Pattern)         │
└──────────────────────────────────────────────────────────────┘
```

Die Engine ist eine reine Funktion:

```ts
applyAction(state: GameState, action: GameAction): ActionResult
//                                   ↳ { state, effects, error }
```

Kein `Date.now()`, kein `Math.random()`, keine I/O. Daraus folgt direkt:

| Anforderung | Wie sie praktisch geschenkt entsteht |
|---|---|
| **Offline-Spiel** (Phase 1) | Engine lokal laufen lassen |
| **Multiplayer** (Phase 3) | Firestore speichert nur das *Aktions-Log*; beide Clients spielen es durch dieselbe Engine und landen zwangsläufig im selben Zustand |
| **Replays** (Phase 5) | Ein Replay **ist** das Aktions-Log. Abspielen = erneut durch die Engine schicken. Es gibt kein separates Replay-Format |
| **Statistiken** (Phase 4) | Aus denselben Effekten abgeleitet, die auch die Animationen steuern |
| **Server-Validierung** (später) | Dieselbe Engine läuft unverändert in einer Cloud Function |
| **Tests** | Reine Funktionen, keine Mocks nötig |

Deshalb ist die Reinheit nicht Ästhetik, sondern der Grund, warum Replay,
Multiplayer und Statistik nicht drei getrennte Systeme werden.

---

## 2. Determinismus: gesäter Zufallsgenerator

`Math.random()` ist in der Engine **verboten**. Stattdessen ein `mulberry32`-PRNG,
dessen Cursor Teil des Spielzustands ist:

```ts
state.rng = { seed: 0xC0FFEE, cursor: 42 }
```

Jeder Zufallsgriff erhöht `cursor`. Zwei Clients mit gleichem `seed` und gleichem
Aktions-Log berechnen **bitgleich** dasselbe Wetter, dieselben Streuschüsse.
Ohne das wäre ein Replay eine Lüge und Multiplayer würde auseinanderlaufen.

---

## 3. Effects: eine Datenstruktur, drei Konsumenten

Die Engine mutiert nicht nur den Zustand — sie erklärt, *was passiert ist*:

```ts
type Effect =
  | { kind: 'shot'; cell: CellIndex; result: 'miss' | 'hit' | 'sunk' | 'decoy' }
  | { kind: 'mine'; cell: CellIndex }
  | { kind: 'radar'; cells: CellIndex[]; count: number }
  | { kind: 'shipSunk'; shipId: string; cells: CellIndex[] }
  | { kind: 'weather'; weatherId: WeatherId }
  | ...
```

Dieselbe Effektliste wird gelesen von:

1. **Animations-Schicht** — `effects` ist das Drehbuch. Ein `shot`-Effekt mit
   `result: 'sunk'` löst Explosion + Sink-Animation aus. Die UI kennt keine
   Spielregeln, sie inszeniert nur.
2. **Statistik-Aggregator** — Trefferquote, Lieblingswaffe, ausgelöste Minen.
3. **Kampflog** — die Textzeilen im Interface.

Neue Fähigkeit ⇒ neuer Effekt-Typ ⇒ Animation und Statistik hängen sich an,
ohne dass die Engine die UI kennt.

---

## 4. Fog of War: das eigentliche Sicherheitsproblem

Bei Schiffe-Versenken ist die Schiffsposition das **Geheimnis des Spiels**.
Läge der komplette Spielzustand in einem Firestore-Dokument, könnte jeder Spieler
mit der Browser-Konsole die gegnerische Flotte auslesen. Firestore-Regeln können
Lesezugriff **nicht** auf einzelne Felder beschränken — nur auf ganze Dokumente.

Deshalb ist der Zustand physisch getrennt:

```
games/{gameId}                    ← öffentlich für beide Spieler
games/{gameId}/actions/{seq}      ← öffentlich, append-only, unveränderlich
games/{gameId}/private/{uid}      ← NUR uid selbst darf lesen  ⟵ Fog of War
```

Die eigene Flotte, Minen und Täuschkörper liegen ausschließlich in
`private/{uid}`. Die Security Rule dafür ist eine Zeile und nicht umgehbar.

### Auflösungsprotokoll (ohne Server)

Der Angreifer kennt das gegnerische Brett nicht, kann den Schuss also nicht
selbst auswerten. Ablauf:

```
Angreifer  ──[ fire(cell) ]──►  actions/  ──►  Verteidiger-Client
                                                  wertet lokal aus
Angreifer  ◄──[ resolve(result) ]──  actions/  ◄──┘
```

Der Verteidiger könnte lügen („daneben"). Gegenmaßnahme ab Tag 1 eingebaut:
Beim Platzieren schreibt jeder Spieler einen **Commitment-Hash**

```ts
commitment = SHA-256( JSON(fleet) + salt )
```

in das öffentliche Spieldokument. Am Spielende werden Flotte und `salt`
offengelegt; jeder Client prüft den Hash nach. Wer gelogen hat, ist beweisbar
überführt — die Partie wird als ungültig markiert.

**Ehrliche Einordnung:** Das verhindert Betrug nicht in Echtzeit, es macht ihn
*erkennbar und bestrafbar*. Echte Echtzeit-Sicherheit braucht einen
autoritativen Server (Cloud Function, Blaze-Plan). Die Engine ist bereits so
gebaut, dass sie dort unverändert läuft — der Wechsel ist später ein
Konfigurationsschritt, kein Rewrite. Siehe `docs/DECISIONS.md`, ADR-004.

---

## 5. Inhalte sind Daten, nicht Code-Verzweigungen

Fähigkeiten, Wetter, Gadgets und Achievements liegen in Registries:

```ts
// game/content/abilities/torpedo.ts
export const torpedo: AbilityDefinition = {
  id: 'torpedo',
  cost: 5,
  targeting: 'line',
  resolve: (draft, ctx, target) => { /* ... */ },
};
```

Kein `switch (abilityType)` irgendwo im Projekt. Eine neue Season-Fähigkeit
(„Tarnschild") ist **eine neue Datei plus eine Registry-Zeile** — Engine, UI und
Statistik ziehen automatisch nach, weil sie über die Registry iterieren.

Genau deshalb ist das Season-System keine Zukunftsmusik, sondern schon jetzt
lauffähige Architektur.

---

## 6. Verzeichnisstruktur

```
src/
├─ app/                  App-Shell, Routing, Provider
├─ game/
│  ├─ engine/            ⬅ REIN. Keine Imports außerhalb von engine/ + content/
│  │  ├─ types.ts        Alle Domänentypen
│  │  ├─ rng.ts          Gesäter PRNG
│  │  ├─ board.ts        Koordinaten, Nachbarschaft, Linien
│  │  ├─ placement.ts    Validierung, Auto-Platzierung
│  │  ├─ reducer.ts      applyAction — das Herzstück
│  │  ├─ victory.ts      Siegbedingungen
│  │  └─ projection.ts   Fog of War: Vollzustand → Spielersicht
│  ├─ content/           Datengetriebene Definitionen
│  │  ├─ abilities/      Radar, Torpedo, Artillerie, Salve, …
│  │  ├─ weather/        Sturm, Nebel, Gewitter, …
│  │  ├─ gadgets/        Freischaltbare Modifikatoren
│  │  └─ achievements/   Deklarative Bedingungen
│  ├─ ai/                Offline-Gegner (Hunt/Target + Dichtekarte)
│  ├─ stats/             Effekte → Statistiken
│  └─ replay/            Log-Abspieler
├─ features/             Feature-Slices (auth, battle, lobby, shop, …)
├─ components/ui/        Design-System-Primitive
├─ stores/               Zustand-Stores
├─ services/firebase/    Repository-Adapter
└─ styles/
```

**Abhängigkeitsregel — nur eine, dafür strikt:**
`engine/` darf nichts importieren außer `engine/` und `content/`.
Wird sie gebrochen, verliert man Replay, Multiplayer-Konsistenz und Tests.

---

## 7. State Management

| Store | Verantwortung |
|---|---|
| `sessionStore` | Auth-Nutzer, Profil, Progression |
| `matchStore` | Aktive Partie: Engine-Zustand, Effekt-Queue, Auswahl |
| `uiStore` | Modals, Sound, Reduced Motion, Theme |
| `lobbyStore` | Offene Spiele, Einladungen |

**Zustand statt Redux Toolkit:** Die Spiellogik liegt bereits in einer reinen
Reducer-Funktion — RTKs Hauptnutzen wäre damit doppelt. Zustand kostet ~1 kB,
hat keine Boilerplate und exzellente TS-Inferenz. Ein Transaktions-Log braucht
das Spiel ohnehin (das Aktions-Log ist eines).

---

## 8. Rendering & Performance

- Spielfeld als **CSS-Grid mit 100 DOM-Zellen** — nicht Canvas. Zugänglich
  (Fokus, Screenreader, Tastatur), einfach zu stylen, mit 100 Zellen völlig
  ausreichend performant.
- Aufwendige Effekte (Explosion, Radar-Sweep, Torpedo-Bahn) liegen als
  **Overlay** über dem Grid — sie lösen kein Re-Layout des Rasters aus.
- Animationen laufen über eine **Effekt-Queue**: Die Engine liefert Effekte,
  ein Player spielt sie sequenziell ab. Dadurch ist das Timing identisch,
  egal ob live gespielt oder ein Replay abgespielt wird.
- `prefers-reduced-motion` wird respektiert und ist zusätzlich manuell schaltbar.

---

## 9. Deployment

- **GitHub Pages** hostet das statische Bundle (`vite build` → `dist/`),
  Deployment über GitHub Actions.
- **Firebase** liefert nur Auth + Firestore — kein Hosting nötig, aber
  kompatibel (`firebase.json` liegt bei, falls du später umziehen willst).
- `base` in `vite.config.ts` ist über `VITE_BASE_PATH` konfigurierbar, damit
  Projektseiten (`/Battleship/`) und eigene Domains beide funktionieren.
- PWA über `vite-plugin-pwa`: installierbar, Offline-Shell, Auto-Update.
