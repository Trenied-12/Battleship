# Battleship 2.0 — Datenmodell

Zwei getrennte Modelle, bewusst nicht identisch:

- **Laufzeitmodell** — was die Engine im Speicher hält (`src/game/engine/types.ts`)
- **Persistenzmodell** — was in Firestore liegt (`src/services/firebase/schema.ts`)

Sie werden über Mapper verbunden. Grund: Firestore kann keine verschachtelten
Arrays, mag flache Dokumente, und das Laufzeitmodell soll sich frei
weiterentwickeln dürfen, ohne dass Altdaten brechen.

---

## Teil A — Laufzeitmodell

### Koordinaten

Zellen werden als **flacher Index 0–99** gespeichert, nicht als `{x, y}`.

```ts
type CellIndex = number;          // y * 10 + x
const cell = (x, y) => y * 10 + x;
```

Begründung: Aktions-Logs werden tausendfach übertragen und gespeichert.
`47` statt `{"x":7,"y":4}` spart im Replay grob 80 % Volumen und macht
Mengenoperationen (`Set<number>`) trivial. Für die Anzeige gibt es
`toLabel(47) === 'H5'`.

### Flotte

```ts
type ShipClass = 'battleship' | 'cruiser' | 'destroyer' | 'submarine';

const FLEET_TEMPLATE = [
  { class: 'battleship', size: 4, count: 1 },   //  4 Zellen
  { class: 'cruiser',    size: 3, count: 2 },   //  6 Zellen
  { class: 'destroyer',  size: 2, count: 3 },   //  6 Zellen
  { class: 'submarine',  size: 1, count: 4 },   //  4 Zellen
];                                              // Σ 20 von 100 Zellen
```

### Ship

```ts
interface Ship {
  id: string;                    // 'p0-bb-0'
  class: ShipClass;
  size: number;
  origin: CellIndex;
  orientation: 'h' | 'v';
  cells: CellIndex[];            // vorberechnet — Engine rechnet nie im Hot Path
  hits: CellIndex[];
  sunk: boolean;

  // Fähigkeiten-Zustand (pro Schiff, nicht global)
  abilityUsed: boolean;          // U-Boot: Tauchen, Schiff: Nebel — einmalig
  submergedUntil: number | null; // Runde, bis zu der es untauchbar ist
  lastSalvoRound: number | null; // Schlachtschiff: Abklingzeit
}
```

`cells` ist bewusst denormalisiert. Es wäre aus `origin` + `orientation`
berechenbar, aber Trefferprüfung ist die häufigste Operation im Spiel —
sie soll ein `Set`-Lookup sein, keine Schleife.

### PlayerState

```ts
interface PlayerState {
  id: string;
  slot: 0 | 1;
  displayName: string;

  // GEHEIM — wird für den Gegner wegprojiziert
  ships: Ship[];
  mines: CellIndex[];            // max. 2
  decoys: CellIndex[];           // Täuschkörper, max. 1

  // Öffentlich
  energy: number;
  gadgets: GadgetId[];           // genau 3, vor dem Match gewählt
  fogZones: FogZone[];           // eigener Nebel — blockt gegnerisches Radar
  abilityCooldowns: Partial<Record<AbilityId, number>>;

  // Was dieser Spieler über den GEGNER weiß
  intel: {
    marks: Record<CellIndex, 'miss' | 'hit' | 'sunk' | 'decoy'>;
    radar: RadarReading[];       // { cells, count, round }
    recon: ReconReading[];       // { area, present, round }
  };

  matchStats: MatchStats;
}
```

`intel` ist der Grund, warum Fog of War sauber funktioniert: Es ist explizit
modelliert, *was ein Spieler weiß* — statt es implizit aus dem Gegnerbrett
abzuleiten und beim Rendern zu hoffen, dass man nichts vergisst.

### GameState

```ts
interface GameState {
  id: string;
  rulesVersion: number;          // Balance-Änderungen brechen alte Replays nicht
  rng: { seed: number; cursor: number };

  phase: 'placement' | 'battle' | 'finished';
  players: [PlayerState, PlayerState];
  activePlayer: 0 | 1;

  turn: number;                  // jede Aktion +1
  round: number;                 // voller Zyklus beider Spieler +1
  extraTurnPending: boolean;

  weather: { current: WeatherId | null; until: number; nextRollRound: number };

  winner: 0 | 1 | null;
  endReason: 'fleetDestroyed' | 'resign' | 'timeout' | 'invalidCommitment' | null;

  log: LogEntry[];
}
```

**Runde vs. Zug:** Energie (+1) wird pro *Zug* des jeweiligen Spielers vergeben,
Wetter (alle 5) und Salve-Abklingzeit (alle 8) zählen in *Runden*. Beides
getrennt zu führen verhindert die klassische Asymmetrie, dass der Startspieler
dauerhaft im Vorteil ist.

### Aktionen — die Quelle der Wahrheit

```ts
type GameAction =
  | { type: 'placeFleet';   player: 0|1; ships: PlacedShip[]; mines: CellIndex[]; decoys: CellIndex[] }
  | { type: 'selectGadgets';player: 0|1; gadgets: GadgetId[] }
  | { type: 'fire';         player: 0|1; cell: CellIndex }
  | { type: 'useAbility';   player: 0|1; ability: AbilityId; target: AbilityTarget }
  | { type: 'resign';       player: 0|1 }
  | { type: 'tick';         player: 0|1 };     // Zeitablauf
```

Jede Aktion ist **klein, serialisierbar und selbsterklärend**. Das gesamte
Spiel ist als `GameAction[]` rekonstruierbar — das ist gleichzeitig das
Replay-Format, das Netzwerkprotokoll und das Testfixture.

---

## Teil B — Firestore-Modell

### `users/{uid}`

```ts
{
  profile:     { displayName, photoURL, createdAt, lastSeenAt, country },
  progression: { level, xp, coins, unlockedGadgets: GadgetId[], loadout: GadgetId[] },
  stats:       PlayerLifetimeStats,
  rating:      { elo, seasonElo, seasonId, wins, losses, streak, bestStreak },
  achievements:{ [achievementId]: { progress, unlockedAt } },
}
```

### `usernames/{lowercaseName}` → `{ uid }`

Eigene Collection, weil Firestore keine Unique Constraints kennt. Eindeutigkeit
wird über die Dokument-ID plus eine `create`-Regel erzwungen, die nur anlegen,
nie überschreiben erlaubt.

### `games/{gameId}` — öffentlich für beide Spieler

```ts
{
  status: 'waiting' | 'placement' | 'active' | 'finished' | 'abandoned',
  playerIds: [uid, uid],          // Array für array-contains-Abfragen
  players: { [uid]: { slot, displayName, ready, lastSeenAt } },
  seed, rulesVersion, createdAt, updatedAt,
  phase, activePlayer, round, turn, weather,
  commitments: { [uid]: sha256Hex },   // Fleet-Hash, siehe ARCHITECTURE §4
  reveal:      { [uid]: { fleet, salt } | null },   // erst am Spielende
  winner, endReason, lastSeq,
}
```

Enthält **keine** Schiffspositionen. Das ist der ganze Punkt.

### `games/{gameId}/actions/{seq}` — append-only

```ts
{ seq: number, by: uid, at: serverTimestamp, action: GameAction }
```

Unveränderlich: `allow update, delete: if false`. Die `seq` als Dokument-ID
(nullgepolstert, `000042`) gibt lexikografische = chronologische Sortierung
gratis und verhindert doppelte Züge über `create`-Semantik.

### `games/{gameId}/private/{uid}` — **Fog of War**

```ts
{ fleet: PlacedShip[], mines: CellIndex[], decoys: CellIndex[], salt: string }
```

```js
allow read, write: if request.auth.uid == uid;   // ← eine Zeile, nicht umgehbar
```

### `replays/{gameId}`

```ts
{
  meta: { players, winner, durationMs, turns, finishedAt, rulesVersion, seed },
  actions: GameAction[],           // kompaktiert in EIN Dokument
  reveal: { [uid]: PlacedShip[] }, // Bretter, jetzt gefahrlos offenlegbar
}
```

Ein Dokument statt Subcollection: Ein Replay wird immer vollständig geladen,
nie teilweise abgefragt. Bei ~120 Zügen × ~40 Byte bleibt man weit unter dem
1-MB-Limit. Bei größeren Modi später Chunking über `replays/{id}/chunks/{n}`.

### Ranglisten

```
leaderboards/global/entries/{uid}      { displayName, elo, wins, losses, updatedAt }
seasons/{seasonId}                     { name, startsAt, endsAt, newAbilityPoll }
seasons/{seasonId}/entries/{uid}       { displayName, seasonElo, … }
friendships/{uid}/friends/{friendUid}  { since, status }
```

Ranglisten sind **denormalisierte Projektionen** — bewusst redundant zu `users`.
Grund: Eine Top-100-Abfrage darf nicht 100 vollständige Nutzerprofile lesen.
Firestore rechnet nach gelesenen Dokumenten ab, und der freie Plan ist knapp.

---

## Teil C — Vertrauensgrenze

Ohne Cloud Functions (Blaze-Plan) gibt es keinen Schreiber, dem man voll trauen
kann. Der Client schreibt seine eigenen Coins und ELO — Security Rules können
das nur **eingrenzen**, nicht verhindern:

- Coins dürfen pro Schreibvorgang um höchstens `+100` steigen
- ELO-Änderungen sind auf ±64 begrenzt
- `unlockedGadgets` darf nur wachsen
- Ein abgeschlossenes Spiel muss existieren und den Nutzer als Sieger führen

Das stoppt Gelegenheitsmanipulation, nicht einen entschlossenen Angreifer.
Die ehrliche Konsequenz steht in `DECISIONS.md` ADR-004: Sobald kompetitive
Ranglisten wirklich zählen sollen, wandert die Belohnungsvergabe in eine Cloud
Function. Alle Schreibpfade laufen deshalb bereits jetzt über
`services/firebase/repositories/` — der Umbau betrifft dann genau eine Schicht.
