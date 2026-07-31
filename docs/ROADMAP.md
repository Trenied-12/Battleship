# Battleship 2.0 — Roadmap

Jede Phase endet in einem **spielbaren Zustand**. Keine Phase hinterlässt
Bauruinen, auf die eine spätere Phase erst Leben bringt.

Legende: `✅ fertig` · `🔨 in Arbeit` · `⬜ offen`

---

## Phase 1 — Grundspiel offline ✅

Das klassische Spiel, vollständig, gegen die KI.

- ✅ Reine Engine: Typen, gesäter PRNG, Brett-Helfer
- ✅ Platzierung: Validierung, Drehen, Auto-Platzierung, Drag & Drop
- ✅ Schießen, Treffer/Fehlschuss/Versenkt, Siegbedingung
- ✅ KI-Gegner (Hunt/Target mit Wahrscheinlichkeitsdichte, 3 Stufen)
- ✅ Battle-UI mit beiden Brettern, Kampflog

**Meilenstein:** Eine Partie ist von Anfang bis Ende spielbar.

---

## Phase 2 — Taktik: Energie, Fähigkeiten, Wetter ✅

Hier wird aus Schiffe-Versenken *Battleship 2.0*.

- ✅ Energiesystem (+1 pro Zug, Sparen vs. Ausgeben)
- ✅ Radar (4) · Torpedo (5) · Artillerie (6) · Aufklärer (3)
- ✅ Minen (2 vor Spielbeginn, Gegner verliert den Zug)
- ✅ Täuschkörper (meldet „Treffer", ist keiner)
- ✅ Schiffsfähigkeiten: U-Boot taucht, Kreuzer verstärkt Radar,
  Schlachtschiff-Salve alle 8 Runden, Nebel gegen Radar
- ✅ Wettersystem alle 5 Runden über Registry
- ✅ Gadget-Loadout: genau 3 pro Match

**Meilenstein:** Das taktische Spiel steht und ist ohne Netzwerk balancierbar.

---

## Phase 3 — Firebase Multiplayer 🔨

- ✅ Security Rules, Indizes, Repository-Schicht
- ✅ Anonyme Auth + Google-Verknüpfung (`linkWithPopup`, UID bleibt erhalten)
- ✅ Lobby: Spiel erstellen, per Code beitreten, offene Partien live
- ✅ Echtzeit-Sync über `onSnapshot` auf die Aktions-Subcollection
- ✅ Auflösungsprotokoll: Angreifer feuert → Verteidiger wertet aus
- ✅ Phantom-Flotte: der Gegner existiert lokal ohne eine einzige Position
- ✅ Commitment-Hash beim Platzieren
- ⬜ **Offenlegung am Spielende** — `revealFleet` und `verifyCommitment` sind
  geschrieben, aber noch nicht am Spielende verdrahtet. Bis dahin ist Betrug
  nicht nachweisbar, nur strukturell begrenzt
- ⬜ **Reconnect** — `drain()` spielt den Log zwar von vorn nach, aber die eigene
  Flotte wird nach einem Reload nicht aus `private/{uid}` zurückgeladen
  (`loadOwnFleet` existiert, wird nicht aufgerufen)
- ⬜ Präsenz-Anzeige im Gefecht (Herzschlag läuft bereits, wird nur nicht gezeigt)
- ⬜ Zug-Zeitlimit

**Risiko, das sich bestätigt hat:** Der Rundenwechsel über zwei Clients ist die
fehleranfälligste Stelle. Zwei Divergenzen wären ohne Test still geblieben — der
RNG-Cursor (nur der Verteidiger verbraucht beim Auflösen Zufall) und die
Buchhaltung des Angreifers auf der eigenen Seite (Salven-Abklingzeit,
Sonarimpuls), die im übersprungenen `resolve` steckte. Beides fängt jetzt
`online.test.ts` ab, indem es zwei getrennte Clients eine volle Partie
durchspielen lässt und nach **jedem** Zug den Zustand vergleicht.

---

## Phase 4 — Konten, Statistiken, Ranglisten ⬜

- ⬜ Profil: Anzeigename (eindeutig), Avatar, Level, Münzen
- ⬜ Lebenszeit-Statistiken aus Effekten aggregiert
- ⬜ Globale, Freundes- und Saison-Rangliste
- ⬜ ELO-Berechnung (K=32, Platzhalter bereits im Modell)
- ⬜ Freundessystem: Anfragen, Duelle

---

## Phase 5 — Replays ⬜

- ⬜ Replay am Spielende schreiben (Log + Offenlegung)
- ⬜ Player: Play/Pause, Schritt vor/zurück, 0,5×–4× Tempo, Sprungmarken
- ⬜ Teilen über Link

**Aufwand niedrig**, weil Architektur und Datenformat bereits stehen: Ein
Replay ist das Aktions-Log durch dieselbe Engine.

---

## Phase 6 — Achievements & Fortschritt ⬜

- ⬜ Achievement-Auswertung auf dem Effekt-Stream
- ⬜ Münzen, Level, XP-Kurve
- ⬜ Shop: Gadgets freischalten (kein Pay2Win — Loadout bleibt bei 3)
- ⬜ Freischalt-Animationen und Fortschrittsanzeigen

---

## Phase 7 — Politur ⬜

- ⬜ Sound-Design (Web Audio, Mixer, stumm-schaltbar)
- ⬜ Haptik auf Mobilgeräten
- ⬜ Mobile-Feinschliff: Ein-Brett-Ansicht mit Wischgeste
- ⬜ Tutorial für die ersten Minuten
- ⬜ Barrierefreiheit: Tastaturspiel, ARIA-Ansagen, Farbenblindheits-Palette
- ⬜ Performance-Budget, Lighthouse-Lauf

---

## Phase 8 — Seasons ⬜

- ⬜ Saison-Rollover, Rangliste zurücksetzen, Belohnungen
- ⬜ Abstimmung über die neue Fähigkeit
- ⬜ Season 1: „Tarnschild" — ein Schiff absorbiert einen Treffer

Bereits durch die Registry-Architektur abgedeckt: eine Datei, eine Zeile.

---

## Bewusst nicht geplant

- **Turniere / Ranglistensaisons mit Preisen** — braucht erst einen
  autoritativen Server (ADR-004)
- **Sprachchat** — Moderationsaufwand steht in keinem Verhältnis
- **Kosmetik-Käufe mit Echtgeld** — widerspricht der Kein-Pay2Win-Vorgabe und
  zieht Steuer- und Verbraucherschutzpflichten nach sich
