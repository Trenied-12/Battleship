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
- ✅ Präsenz-Anzeige und Zuguhr im Gefecht
- ⬜ **Zug-Zeitlimit mit Konsequenz.** Die Uhr läuft und meldet Überschreitung,
  aber niemand kann den Sieg beanspruchen. Ein Anspruch müsste eine Aufgabe im
  Namen des Gegners schreiben — ohne Server ist das ein Betrugsvektor, den
  jeder Client sofort auslösen könnte. Machbar wäre eine Prüfung über die
  Server-Zeitstempel im Log; das ist Arbeit für eine eigene Sitzung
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
- ✅ ELO (K=32, verdoppelt in den ersten 10 Partien zur Einstufung)
- ✅ Globale Rangliste über die denormalisierte Projektion
- ✅ Ergebnis eines Online-Duells wird per Transaktion aufs Konto gebucht
- ⬜ Anzeigename frei wählbar (aktuell aus der UID abgeleitetes Rufzeichen)
- ⬜ Freundes- und Saison-Rangliste, Freundessystem
- ⬜ **Offline-Fortschritt bleibt offline.** Die Security Rules begrenzen jeden
  Schreibvorgang auf eine Partie (max. 150 Münzen, ±64 ELO, ein Sieg). Das ist
  Absicht — eine Regel kann „ich habe 50 Partien im Zug gespielt" nicht von
  „ich habe localStorage editiert" unterscheiden. Ein Massen-Upload braucht
  einen Server, der mitzählt (ADR-004)

---

## Phase 5 — Replays ✅

- ✅ Aufzeichnung am Spielende, lokal gespeichert (die letzten 12)
- ✅ Player: Play/Pause, Schritt vor/zurück, Zeitleiste, 0,5×–4× Tempo
- ✅ Funktioniert auch für Online-Partien: jede Aktion trägt die Auflösung mit
  sich, mit der sie damals gewertet wurde
- ⬜ Teilen über Link (`replays/{gameId}` in Firestore ist vorbereitet, das
  Veröffentlichen fehlt)

Die Architektur hat gehalten, was sie versprach: Der Abspieler ruft
`replayTo(replay, step)` und rendert das Ergebnis — es gibt keine zweite
Spiellogik und kein eigenes Replay-Format.

---

## Phase 7 — Politur 🔨

- ✅ **Seekriegsakademie**: jede Fähigkeit mit Kosten und Wirkung, jedes Wetter,
  jedes Gadget, jede Schiffsklasse — direkt aus den Registries erzeugt, damit
  sie nicht veralten kann
- ✅ **Sound**, vollständig synthetisiert (Web Audio, keine Audiodateien): Treffer,
  Fehlschuss, Versenkung, Mine, Radar-Sweep, Torpedo, Wetter, Sieg, Niederlage.
  Hängt am selben Effekt-Strom wie die Animationen, respektiert den Schalter im
  Menü und ist stumm, wenn der Browser kein Audio erlaubt
- ⬜ Haptik auf Mobilgeräten
- ⬜ Mobile-Feinschliff: Wischgeste statt Umschalt-Knöpfen
- ⬜ Erklär-Overlay beim allerersten Gefecht (die Akademie deckt das Wissen ab,
  aber niemand liest sie ungefragt)
- ⬜ Barrierefreiheit: Tastaturspiel, ARIA-Ansagen, Farbenblindheits-Palette
- ⬜ Performance-Budget, Lighthouse-Lauf

---

## Phase 8 — Seasons 🔨

- ✅ **Season 1: „Tarnschild"** — 3 Energie legen einen Schild auf ein Schiff,
  der nächste Treffer darauf wird geschluckt und dem Gegner als „daneben"
  gemeldet. Zweimal pro Gefecht
- ✅ Season-Struktur (`content/seasons.ts`): Fähigkeiten tragen `season: n`,
  Hotbar und Akademie blenden sie automatisch ein
- ⬜ Saison-Rollover, Rangliste zurücksetzen, Belohnungen
- ⬜ Abstimmung über die nächste Fähigkeit

Der Registry-Anspruch hat sich bestätigt: eine Datei, eine Registry-Zeile, zwei
i18n-Einträge — Hotbar, Akademie, KI und Statistik zogen ohne eine Änderung nach.

**Was die Umsetzung zusätzlich zutage gefördert hat:** Der Eingriff in
`resolveImpact` legte einen bestehenden, schwerwiegenden Fehler offen. Ein
geschluckter Treffer markiert sein Feld als „daneben", und ein solches Feld ist
danach dauerhaft unbeschießbar — der Standardschuss verweigert es, Artillerie
überspringt es, der Torpedo läuft hindurch. Weil ein Schiff nur sinkt, wenn
*alle* Felder getroffen sind, war jedes Schiff mit dem Gadget „Verstärkter
Rumpf" **unversenkbar**. Aufgefallen war es nie, weil die KI dieses Gadget nicht
ausrüstet. Geschluckte Schüsse zählen jetzt zur Versenkungsschwelle; drei Tests
halten das fest.

---

## Bewusst nicht geplant

- **Turniere / Ranglistensaisons mit Preisen** — braucht erst einen
  autoritativen Server (ADR-004)
- **Sprachchat** — Moderationsaufwand steht in keinem Verhältnis
- **Kosmetik-Käufe mit Echtgeld** — widerspricht der Kein-Pay2Win-Vorgabe und
  zieht Steuer- und Verbraucherschutzpflichten nach sich
