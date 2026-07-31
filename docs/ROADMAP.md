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

## Balance — Regelversion 2 ✅

Nachträgliche Korrektur an Phase 2, weil zwei Fähigkeiten das Spiel verzerrten.

- ✅ **Torpedo** 5 → 7 Energie, Lauf auf 6 Felder begrenzt. Er lief vorher die
  ganze Reihe ab und war damit *billiger und besser* als die Artillerie
- ✅ **Artillerie** 6 → 4 Energie. Sie war strikt dominiert und wurde nie gewählt
- ✅ **Nebel** von „einmal pro Schiff" (= zehnmal) auf **zweimal pro Gefecht**.
  Aneinandergereiht schaltete das gegnerisches Radar für die ganze Partie ab
- ✅ **Salve** Abklingzeit 8 → 7 Runden
- ✅ **Dichter Nebel** seltener (Gewicht 8 → 5) — er bestraft den Spieler, der
  Energie gespart hat, und belohnt niemanden
- ✅ **Spieler 2 startet mit +1 Energie** als Ausgleich für den ersten Zug

Gemessen über 160 KI-gegen-KI-Partien: **50,6 %** Siegquote für den Spieler, der
zuerst schießt. `balance.test.ts` hält den Wert dauerhaft in einem Korridor.

---

## Phase 3 — Firebase Multiplayer 🔨

- ✅ Security Rules, Indizes, Repository-Schicht
- ✅ Anonyme Auth + Google-Verknüpfung (`linkWithPopup`, UID bleibt erhalten)
- ✅ Lobby: Spiel erstellen, per Code beitreten, offene Partien live
- ✅ Echtzeit-Sync über `onSnapshot` auf die Aktions-Subcollection
- ✅ Auflösungsprotokoll: Angreifer feuert → Verteidiger wertet aus
- ✅ Phantom-Flotte: der Gegner existiert lokal ohne eine einzige Position
- ✅ Commitment-Hash beim Platzieren
- ✅ Offenlegung am Spielende; jeder Client prüft den Hash des Gegners und
  meldet einen Bruch als ungültige Partie
- ✅ Reconnect: eigene Flotte wird aus `private/{uid}` zurückgeladen, der Log
  von vorn nachgespielt
- ⬜ Präsenz-Anzeige im Gefecht (Herzschlag läuft, wird nur nicht angezeigt)
- ⬜ Zug-Zeitlimit
- ⬜ **Ungetestet:** ein echter Beitritt mit zwei getrennten Konten. Aus einem
  Browser heraus teilen sich beide Tabs dieselbe anonyme UID

**Risiko, das sich bestätigt hat:** Der Rundenwechsel über zwei Clients ist die
fehleranfälligste Stelle. Zwei Divergenzen wären ohne Test still geblieben — der
RNG-Cursor (nur der Verteidiger verbraucht beim Auflösen Zufall) und die
Buchhaltung des Angreifers auf der eigenen Seite (Salven-Abklingzeit,
Sonarimpuls), die im übersprungenen `resolve` steckte. Beides fängt jetzt
`online.test.ts` ab, indem es zwei getrennte Clients eine volle Partie
durchspielen lässt und nach **jedem** Zug den Zustand vergleicht.

---

## Phase 6 — Achievements & Fortschritt ✅

Vorgezogen, weil es ohne Serverabhängigkeit funktioniert und jedem Gefecht
sofort Bedeutung gibt.

- ✅ Achievement-Registry mit 10 Einträgen, rein und getestet
- ✅ Münzen, XP, quadratische Levelkurve
- ✅ Werft: Gadgets freischalten (Loadout bleibt bei 3 — kein Pay2Win)
- ✅ Fortschrittsanzeigen im Ergebnisbildschirm und auf eigener Seite
- ✅ Speicherung in `localStorage`, damit auch Spieler ohne Konto Fortschritt
  behalten

---

## Phase 4 — Konten, Statistiken, Ranglisten 🔨

- ✅ Profil mit Level, Münzen und Lebenszeit-Statistiken
- ✅ Trefferquote, Siegquote, Serien, Lieblingswaffe, schnellster Sieg
- ⬜ Anzeigename frei wählbar (aktuell aus der UID abgeleitetes Rufzeichen)
- ⬜ Statistiken nach Firestore synchronisieren — bisher nur lokal
- ⬜ Globale, Freundes- und Saison-Rangliste
- ⬜ ELO-Berechnung (K=32, Konstanten stehen bereits)
- ⬜ Freundessystem: Anfragen, Duelle

---

## Phase 5 — Replays ⬜

- ⬜ Replay am Spielende schreiben (Log + Offenlegung)
- ⬜ Player: Play/Pause, Schritt vor/zurück, 0,5×–4× Tempo, Sprungmarken
- ⬜ Teilen über Link

**Aufwand weiterhin niedrig**, weil Architektur und Datenformat stehen: Ein
Replay ist das Aktions-Log durch dieselbe Engine. Der Online-Modus schreibt das
Log bereits vollständig nach Firestore — es fehlt der Abspieler, nicht die Daten.

---

## Phase 7 — Politur 🔨

- ✅ **Seekriegsakademie**: jede Fähigkeit mit Kosten und Wirkung, jedes Wetter,
  jedes Gadget, jede Schiffsklasse — direkt aus den Registries erzeugt, damit
  sie nicht veralten kann
- ⬜ Sound-Design (Web Audio, Mixer, stumm-schaltbar) — der Schalter im Menü
  existiert und speichert, es hängt nur noch nichts daran
- ⬜ Haptik auf Mobilgeräten
- ⬜ Mobile-Feinschliff: Ein-Brett-Ansicht mit Wischgeste
- ⬜ Erklär-Overlay beim allerersten Gefecht
- ⬜ Barrierefreiheit: Tastaturspiel, ARIA-Ansagen, Farbenblindheits-Palette
- ⬜ Performance-Budget, Lighthouse-Lauf

---

## Phase 8 — Seasons ⬜

- ⬜ Saison-Rollover, Rangliste zurücksetzen, Belohnungen
- ⬜ Abstimmung über die neue Fähigkeit
- ⬜ Season 1: „Tarnschild" — ein Schiff absorbiert einen Treffer

Die Registry-Architektur trägt das weiterhin (eine Datei, eine Zeile), und die
Seiten der Akademie ziehen automatisch nach. Bewusst **nicht** angefangen:
„Tarnschild" braucht ein neues Feld am Schiff und einen Eingriff in
`resolveImpact` — also genau in den Pfad, durch den jeder Schuss läuft. Das
gehört an den Anfang einer Sitzung mit Zeit für Tests, nicht ans Ende.

---

## Bewusst nicht geplant

- **Turniere / Ranglistensaisons mit Preisen** — braucht erst einen
  autoritativen Server (ADR-004)
- **Sprachchat** — Moderationsaufwand steht in keinem Verhältnis
- **Kosmetik-Käufe mit Echtgeld** — widerspricht der Kein-Pay2Win-Vorgabe und
  zieht Steuer- und Verbraucherschutzpflichten nach sich
