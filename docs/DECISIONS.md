# Architecture Decision Records

Kurze Begründungen für Entscheidungen, die später teuer rückgängig zu machen sind.

---

## ADR-001 — Reine, deterministische Engine getrennt von React

**Entscheidung:** Die gesamte Spiellogik liegt in `src/game/engine/` als reine
Funktionen ohne Abhängigkeiten. Zufall läuft über einen gesäten PRNG, dessen
Cursor Teil des Zustands ist.

**Alternative:** Logik in React-Hooks/Komponenten, wie es viele Tutorials zeigen.

**Warum so:** Replay, Multiplayer-Synchronisation und Statistik sind sonst drei
unabhängige Systeme, die sich zwangsläufig auseinanderentwickeln. Mit einer
deterministischen Engine sind sie *eine* Sache, aus drei Blickwinkeln betrachtet.
Ein Replay ist buchstäblich das Netzwerkprotokoll noch einmal abgespielt.

**Preis:** Mehr Anfangsdisziplin. Der Zustand darf nicht in Komponenten
„nachgebessert" werden — jede Regeländerung muss durch die Engine.

---

## ADR-002 — Aktions-Log als Quelle der Wahrheit (Event Sourcing)

**Entscheidung:** Firestore speichert eine append-only Aktionsliste. Das
Spieldokument ist ein abgeleiteter Snapshot für Lobby-Anzeige und schnellen
Wiedereinstieg, nicht die Wahrheit.

**Alternative:** Vollen Spielzustand bei jedem Zug überschreiben.

**Warum so:**
- Replays entstehen ohne Zusatzaufwand
- Kein Lost Update bei gleichzeitigen Schreibvorgängen
- Nachträgliche Betrugsanalyse ist möglich
- `create`-only Regeln sind viel schärfer formulierbar als `update`-Regeln

**Preis:** Beim Wiedereinstieg müssen N Aktionen nachgespielt werden. Bei ~120
Zügen pro Partie irrelevant; ab 500 wird der Snapshot als Checkpoint genutzt.

---

## ADR-003 — Fog of War über private Subcollections

**Entscheidung:** Geheime Daten liegen in `games/{gameId}/private/{uid}`.

**Alternative:** Alles in einem Dokument und der Client blendet aus.

**Warum so:** Firestore-Regeln arbeiten auf Dokumentebene. „Der Client zeigt es
einfach nicht an" ist keine Sicherheit — ein Blick ins Netzwerk-Tab genügt, um
die gegnerische Flotte zu sehen. Getrennte Dokumente machen das Auslesen
technisch unmöglich statt nur unbequem.

---

## ADR-004 — Serverloses Vertrauensmodell mit Commitment-Hashes

**Entscheidung:** Kein autoritativer Server. Der Verteidiger wertet Treffer auf
seinem eigenen Brett aus. Betrug wird über SHA-256-Commitments *nachweisbar*
statt *unmöglich* gemacht.

**Alternative A:** Cloud Functions als Schiedsrichter — erfordert Blaze-Plan
(Kreditkarte hinterlegt, auch wenn das Freikontingent real ausreicht).
**Alternative B:** Vollständige Zero-Knowledge-Beweise — massiv überzogen.

**Warum so:** Die Vorgabe lautet „kostenlos online". Der Spark-Plan schließt
Cloud Functions aus. Commitments kosten nichts, sind ~30 Zeilen Code und decken
den realistischen Fall ab (Freundesduelle, Gelegenheitsspieler).

**Ausdrücklicher Vorbehalt:** Für gewertete Ranglisten mit echtem Anreiz reicht
das nicht. Ein Verteidiger kann in Echtzeit lügen und die Partie abbrechen,
bevor es auffliegt. Der Migrationspfad ist vorbereitet: Die Engine läuft
unverändert in einer Cloud Function, weil sie keine Browser-APIs benutzt.
Betroffen wäre nur `services/firebase/`.

---

## ADR-005 — Zustand statt Redux Toolkit

**Entscheidung:** Zustand.

**Warum so:** Die Spiellogik *ist* bereits ein Reducer mit Aktions-Log. RTK
würde dieselbe Struktur ein zweites Mal darüberlegen. Zustand kostet ~1 kB,
braucht keinen Provider und hat bessere TS-Inferenz ohne Generics-Akrobatik.

**Preis:** Keine Redux DevTools-Zeitreise ab Werk. Kompensiert durch das
Aktions-Log — man kann jeden Spielzustand aus dem Log rekonstruieren, was für
dieses Projekt sogar aussagekräftiger ist.

---

## ADR-006 — Inhalte als Registries statt Verzweigungen

**Entscheidung:** Fähigkeiten, Wetter, Gadgets und Achievements sind
Datenobjekte in Registry-Maps.

**Warum so:** Das Season-System ist eine Kernanforderung. Wäre jede Fähigkeit
ein `case` in einem `switch`, müsste eine neue Season-Fähigkeit an ~8 Stellen
eingetragen werden (Engine, UI-Liste, Kostenanzeige, Statistik, Achievements,
KI, Replay, Tooltips). Über eine Registry ist es **eine Datei plus eine Zeile**,
alle Konsumenten iterieren automatisch mit.

---

## ADR-007 — Zellindex 0–99 statt `{x, y}`

**Entscheidung:** Flacher Index, Umrechnung nur an der Anzeigegrenze.

**Warum so:** Kompaktere Logs (~80 % kleiner), `Set<number>` statt
Objektvergleich, günstigere Firestore-Dokumente. Die Anzeige („H5") ist eine
reine Formatierungsfrage und gehört nicht ins Kernmodell.

---

## ADR-008 — DOM-Grid statt Canvas

**Entscheidung:** 100 `<button>`-Elemente in einem CSS-Grid.

**Warum so:** Zugänglichkeit (Tastatur, Screenreader, Fokus) ist bei Canvas
teuer nachzubauen und bei DOM geschenkt. 100 Elemente sind für React trivial.
Aufwendige Effekte liegen als Overlay darüber und lösen kein Re-Layout aus.

**Grenze:** Bei einem späteren 20×20-Modus mit Partikeln pro Zelle würde ich
das Overlay auf Canvas umstellen — das Raster selbst bliebe DOM.

---

## ADR-009 — `rulesVersion` in jedem Spiel und Replay

**Entscheidung:** Jede Partie speichert die Regelversion, unter der sie lief.

**Warum so:** Balance-Änderungen sind unvermeidlich (Radar kostet 4 statt 3).
Ohne Version würde jedes Balancing-Update sämtliche Altreplays still
verfälschen — sie liefen mit neuen Kosten durch und ergäben Unsinn. Mit Version
kann der Replay-Player die historische Kostentabelle laden.

---

## ADR-010 — Deutsch in der UI, Englisch im Code

**Entscheidung:** Bezeichner, Kommentare und Commits auf Englisch; alle
sichtbaren Texte laufen über `src/i18n/de.ts`.

**Warum so:** Gemischtsprachiger Code (`schiffVersenken(target)`) wird
unwartbar, sobald jemand anderes beiträgt. Sichtbare Texte zentral zu halten
kostet jetzt fast nichts und macht eine englische Fassung später zu einer
einzigen zusätzlichen Datei.
