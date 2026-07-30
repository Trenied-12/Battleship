# Battleship 2.0

Taktisches Schiffe-Versenken: 10×10-Raster, aber mit Energiehaushalt,
Spezialwaffen, Schiffsfähigkeiten, Wetterumschwüngen und Online-Duellen.

**Status:** Phase 1 & 2 fertig und spielbar (Offline-Gefecht gegen die KI).
Phase 3–8 siehe [Roadmap](docs/ROADMAP.md).

```bash
npm install
npm run dev
```

Ohne Firebase-Konfiguration läuft das komplette Offline-Spiel — Online-Features
schalten sich still ab, statt Fehler zu werfen.

---

## Was das Spiel anders macht

| System | Kern |
|---|---|
| **Energie** | +1 pro Zug, Obergrenze 15. Sparen oder sofort ausgeben? |
| **Aufklärung** | Radar nennt nur die **Anzahl** Schiffe, nie die Position. Der Aufklärer beantwortet ganze Quadranten mit ja/nein |
| **Ordnance** | Artillerie (3 Felder), Torpedo (läuft die Reihe entlang), Salve (3 Einschläge) |
| **Fallen** | Minen kosten den Angreifer den Zug. Täuschkörper melden „Treffer!" ohne Schaden |
| **Schiffe** | U-Boot taucht ab, Kreuzer verstärkt das Radar, Schlachtschiff feuert Salven, jedes Schiff kann einmal Nebel legen |
| **Wetter** | Alle 5 Runden: Sturm, dichter Nebel, Gewitter, hoher Seegang, Flaute, Sonnensturm, Seitenwind |
| **Gadgets** | 12 freischaltbar — aber **nur 3 pro Match**. Mehr Besitz = mehr Auswahl, nie mehr Macht |

Ein Treffer bringt einen weiteren Schuss (klassische Regel), aber nur beim
kostenlosen Standardschuss — sonst würde eine Glückssträhne Partien entscheiden.

---

## Architektur in einem Absatz

Die gesamte Spiellogik liegt in `src/game/engine/` als **reine, deterministische
Funktionen ohne jede Abhängigkeit**. Zufall läuft über einen gesäten PRNG, dessen
Cursor Teil des Spielzustands ist. Daraus folgt fast alles andere:

- **Replays** sind das Aktions-Log noch einmal durch dieselbe Engine — es gibt kein zweites Format
- **Multiplayer** synchronisiert nur Aktionen; beide Clients rechnen zwangsläufig dasselbe Ergebnis
- **Statistiken** und **Animationen** lesen denselben Effekt-Stream
- Die KI bekommt die **projizierte** Spielersicht und kann deshalb strukturell nicht schummeln

Details: [ARCHITECTURE.md](docs/ARCHITECTURE.md) ·
[DATA-MODEL.md](docs/DATA-MODEL.md) · [DECISIONS.md](docs/DECISIONS.md)

```
src/
├─ game/engine/     REIN. Keine Imports außer engine/ + content/
├─ game/content/    Fähigkeiten, Wetter, Gadgets als Registries
├─ game/ai/         Hunt/Target mit Wahrscheinlichkeitsdichte
├─ features/        UI-Slices (battle, placement, menu, setup)
├─ stores/          Zustand
└─ services/firebase/
```

**Die eine Regel, die zählt:** `engine/` importiert nichts außer sich selbst und
`content/`. Wird sie gebrochen, verliert das Projekt Replays,
Multiplayer-Konsistenz und Testbarkeit auf einen Schlag.

---

## Eine neue Fähigkeit hinzufügen

Season-Inhalte sind bewusst billig:

1. Datei in `src/game/content/abilities/` gegen das `AbilityDefinition`-Interface
2. Eine Zeile in `abilities/index.ts`
3. Name und Beschreibung in `src/i18n/de.ts`

Engine, Hotbar, KI und Statistik ziehen automatisch nach — sie iterieren über die
Registry, statt auf IDs zu verzweigen.

---

## Sicherheit: was geschützt ist und was nicht

**Strukturell sicher.** Die gegnerische Flotte liegt in
`games/{id}/private/{uid}` und ist per Security Rule nur für den Besitzer lesbar.
Kein Client bekommt sie je zu sehen — auch nicht im Netzwerk-Tab.

**Nachweisbar, nicht verhindert.** Ohne Cloud Functions (der Spark-Plan ist
gratis, Functions brauchen Blaze) wertet der Verteidiger eingehende Schüsse
selbst aus und *könnte* lügen. Deshalb veröffentlicht jeder Spieler beim
Aufstellen einen SHA-256-Commitment-Hash seiner Flotte; am Ende wird offengelegt
und geprüft.

Für Freundesduelle reicht das. Für gewertete Ranglisten mit echtem Anreiz nicht —
dann gehört die Auflösung auf einen Server. Die Engine läuft dort unverändert,
weil sie keine Browser-APIs benutzt. Vollständige Begründung: **ADR-004**.

Gleiches gilt für Münzen und ELO: Die Rules **begrenzen** Client-Schreibvorgänge
(max. +150 Münzen, ±64 ELO), sie verifizieren sie nicht.

---

## Befehle

```bash
npm run check
```

`check` führt Typecheck, Lint und Tests zusammen aus — der Befehl vor jedem
Commit. Weitere Skripte: `npm run dev`, `npm test`, `npm run build`.

Die wichtigsten Tests prüfen Eigenschaften, die im UI **still** kaputtgehen:
identische Seeds erzeugen identische Partien, ein Aktions-Log spielt sich exakt
nach, und die Projektion lässt keine Schiffsposition durchsickern.

---

## Deployment

**Frontend → GitHub Pages.** `.github/workflows/deploy.yml` testet, baut und
deployt bei jedem Push auf `main`. `VITE_BASE_PATH` wird automatisch auf
`/<repo>/` gesetzt — bei eigener Domain die Zeile entfernen, sonst laufen alle
Assets in 404.

**Backend → Firebase.** `.env.example` nach `.env.local` kopieren, Projektwerte
eintragen, dann Rules und Indizes deployen:

```bash
npm run firebase:rules
```

Die Firebase-Web-Keys sind **keine Geheimnisse** — sie identifizieren das
Projekt, berechtigen aber zu nichts. Der Zugriff wird ausschließlich durch
`firebase/firestore.rules` entschieden.

---

## Bekannte Einschränkungen

- **Phase 3–8 sind noch nicht gebaut.** Menüeinträge dafür sind sichtbar und als
  „Kommt in Phase N" markiert, statt ins Leere zu führen.
- **Kein Sound.** Vorgesehen für Phase 7; der Umschalter im Menü existiert
  bereits und speichert seine Einstellung.
- **Münzen aus dem Ergebnisbildschirm werden noch nicht gespeichert** — das
  braucht die Konten aus Phase 4. Der Bildschirm sagt das auch offen.
- `vite-plugin-pwa` zieht über `workbox-build` eine Kette mit einer bekannten
  DoS-Advisory (`brace-expansion`). Reine Build-Zeit-Abhängigkeit, sie landet
  nicht im ausgelieferten Bundle.
