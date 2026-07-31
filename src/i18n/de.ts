/**
 * German UI strings.
 *
 * Every visible sentence lives here; the engine only ever emits keys (ADR-010).
 * Adding English later means adding one sibling file and a language switch —
 * no component has to change.
 */

export const de = {
  app: {
    title: 'Battleship 2.0',
    tagline: 'Taktisches Schiffe-Versenken',
  },

  menu: {
    play: 'Spielen',
    playDesc: 'Gefecht gegen die KI',
    multiplayer: 'Online-Duell',
    multiplayerDesc: 'Gegen echte Gegner',
    profile: 'Profil',
    profileDesc: 'Level, Rang und Ausrüstung',
    leaderboard: 'Rangliste',
    leaderboardDesc: 'Global, Freunde, Saison',
    stats: 'Statistiken',
    statsDesc: 'Deine Gefechtsbilanz',
    shop: 'Werft',
    shopDesc: 'Gadgets freischalten',
    achievements: 'Auszeichnungen',
    achievementsDesc: 'Orden und Fortschritt',
    replays: 'Aufzeichnungen',
    replaysDesc: 'Vergangene Gefechte ansehen',
    comingSoon: 'In Vorbereitung',
    phaseHint: 'Kommt in Phase {phase}',
  },

  setup: {
    title: 'Gefecht vorbereiten',
    difficulty: 'Gegner',
    loadout: 'Ausrüstung',
    loadoutHint: 'Wähle genau {count} Gadgets. Mehr Besitz bedeutet mehr Auswahl — nie mehr Macht.',
    selected: '{n} von {max} gewählt',
    start: 'Flotte aufstellen',
    startOnline: 'Weiter zur Lobby',
    locked: 'Ab Stufe {level}',
    notOwned: 'Nicht freigeschaltet',
  },

  difficulty: {
    recruit: 'Rekrut',
    recruitDesc: 'Schießt fast zufällig, nutzt keine Fähigkeiten.',
    officer: 'Offizier',
    officerDesc: 'Sucht systematisch und setzt Radar ein.',
    admiral: 'Admiral',
    admiralDesc: 'Wahrscheinlichkeitsanalyse, Randwissen, volle Fähigkeiten.',
  },

  placement: {
    title: 'Flotte aufstellen',
    subtitle: 'Platziere deine Schiffe, dann zwei Minen und einen Täuschkörper.',
    fleet: 'Flotte',
    rotate: 'Drehen',
    rotateHint: 'Rechtsklick oder R',
    auto: 'Zufällig',
    clear: 'Zurücksetzen',
    confirm: 'Gefecht beginnen',
    stepShips: 'Schiffe',
    stepMines: 'Minen',
    stepDecoys: 'Täuschkörper',
    minesLeft: 'Noch {n} Minen',
    decoysLeft: 'Noch {n} Täuschkörper',
    minesHint: 'Minen kosten den Gegner seinen Zug, wenn er darauf schießt.',
    decoysHint: 'Ein Täuschkörper meldet „Treffer!" — beschädigt aber nichts.',
    dragHint: 'Ziehen zum Platzieren, Klick zum Aufnehmen.',
    ready: 'Bereit',
  },

  battle: {
    yourWaters: 'Eigene Gewässer',
    enemyWaters: 'Feindliche Gewässer',
    yourTurn: 'Du bist am Zug',
    enemyTurn: 'Gegner am Zug',
    round: 'Runde',
    turn: 'Zug',
    energy: 'Energie',
    weather: 'Wetter',
    abilities: 'Fähigkeiten',
    fleetStatus: 'Flottenstatus',
    log: 'Gefechtslog',
    resign: 'Aufgeben',
    resignConfirm: 'Gefecht wirklich aufgeben?',
    selectTargets: 'Noch {n} Ziele wählen',
    cancel: 'Abbrechen',
    thinking: 'Gegner überlegt …',
    swapBoard: 'Karte wechseln',
  },

  ability: {
    shot: 'Standardschuss',
    shotDesc: 'Ein Feld angreifen. Kostenlos. Ein Treffer bringt einen weiteren Schuss.',
    radar: 'Radar',
    radarDesc: 'Meldet nur die ANZAHL der Schiffe im Bereich, nie die Position. Ein lebender Kreuzer vergrößert die Reichweite.',
    artillery: 'Artillerie',
    artilleryDesc: 'Drei Felder in einer Linie unter Beschuss.',
    torpedo: 'Torpedo',
    torpedoDesc: 'Läuft durch die ganze Reihe und trifft das erste Schiff.',
    recon: 'Aufklärer',
    reconDesc: 'Großer Bereich. Antwort nur: Schiff vorhanden — ja oder nein.',
    salvo: 'Salve',
    salvoDesc: 'Drei gleichzeitige Einschläge. Nur mit lebendem Schlachtschiff, alle 8 Runden.',
    dive: 'Tauchen',
    diveDesc: 'Ein U-Boot taucht ab und ist 2 Runden unverwundbar. Einmal pro Spiel.',
    smoke: 'Nebel',
    smokeDesc: 'Ein Schiff vernebelt seine Umgebung. Blockiert 3 Runden feindliches Radar.',
    repair: 'Notreparatur',
    repairDesc: 'Repariert einen Treffer an einem noch schwimmenden Schiff. Einmal pro Gefecht.',

    free: 'Gratis',
    cost: '{n} Energie',
    notEnoughEnergy: 'Zu wenig Energie',
    blockedByFog: 'Dichter Nebel blockiert Fähigkeiten',
    groundedByCrosswind: 'Seitenwind — schwere Waffen unbrauchbar',
    salvoOnCooldown: 'Salve lädt noch',
    noBattleship: 'Kein Schlachtschiff mehr',
    noSubmarine: 'Kein U-Boot verfügbar',
    noSmokeShip: 'Kein Schiff verfügbar',
    gadgetMissing: 'Gadget nicht ausgerüstet',
    chargeSpent: 'Bereits verbraucht',
    nothingToRepair: 'Nichts zu reparieren',
  },

  ship: {
    battleship: 'Schlachtschiff',
    cruiser: 'Kreuzer',
    destroyer: 'Zerstörer',
    submarine: 'U-Boot',
  },

  weather: {
    clear: 'Klare Sicht',
    clearDesc: 'Keine Effekte.',
    storm: 'Sturm',
    stormDesc: 'Aufklärung kostet doppelt.',
    denseFog: 'Dichter Nebel',
    denseFogDesc: 'Alle Spezialfähigkeiten deaktiviert.',
    thunderstorm: 'Gewitter',
    thunderstormDesc: 'Alle Minen detonieren sofort.',
    highSeas: 'Hoher Seegang',
    highSeasDesc: 'Schüsse können ein Feld abdriften.',
    deadCalm: 'Flaute',
    deadCalmDesc: 'Beide Seiten erhalten Bonusenergie.',
    solarFlare: 'Sonnensturm',
    solarFlareDesc: 'Radarwerte sind ungenau.',
    crosswind: 'Seitenwind',
    crosswindDesc: 'Artillerie, Torpedo und Salve unbrauchbar.',
  },

  gadget: {
    reinforcedHull: 'Verstärkter Rumpf',
    reinforcedHullDesc: 'Jedes Schiff steckt den ersten Treffer weg.',
    extraMine: 'Zusätzliche Mine',
    extraMineDesc: 'Eine dritte Mine.',
    extraDecoy: 'Zusätzlicher Täuschkörper',
    extraDecoyDesc: 'Ein zweiter Täuschkörper.',
    efficientRadar: 'Effizientes Radar',
    efficientRadarDesc: 'Radar kostet 1 Energie weniger.',
    rapidCharge: 'Schnellladung',
    rapidChargeDesc: 'Jede dritte Runde +1 Energie.',
    sonarPulse: 'Sonarimpuls',
    sonarPulseDesc: 'Der erste Radarscan des Gefechts ist gratis.',
    evasiveManeuvers: 'Ausweichmanöver',
    evasiveManeuversDesc: 'Tauchgänge dauern 3 statt 2 Runden.',
    heavyOrdnance: 'Schwere Munition',
    heavyOrdnanceDesc: 'Artillerie trifft 4 statt 3 Felder.',
    minesweeper: 'Minenräumer',
    minesweeperDesc: 'Die erste getroffene Mine kostet dich nicht den Zug.',
    spotter: 'Späher',
    spotterDesc: 'Nach einem Treffer wird ein Nachbarfeld aufgeklärt.',
    emergencyRepair: 'Notreparatur',
    emergencyRepairDesc: 'Schaltet die Fähigkeit „Notreparatur" frei.',
    stormRider: 'Sturmfahrer',
    stormRiderDesc: 'Wetter wirkt sich nicht auf dich aus.',
  },

  // Log lines are phrased as console entries, not as sentences with a subject.
  // "{player} hat …" breaks the moment the local player is called "Du"
  // ("Du hat aufgegeben"), and the same trap waits in every other language.
  log: {
    battleStart: 'Gefecht eröffnet.',
    fleetReady: '{player}: Flotte aufgestellt.',
    victory: 'Sieg für {player}!',
    resigned: 'Aufgabe: {player}.',
    hit: '{actor} → {cell}: Treffer.',
    miss: '{actor} → {cell}: daneben.',
    sunk: '{actor}: {ship} versenkt!',
    mine: 'Mine auf {cell} detoniert — Zug verloren.',
    radar: 'Radar: {count} Schiff(e) im Sektor.',
    radarUnreliable: 'Radar: {count} Schiff(e) — Messung unzuverlässig.',
    radarBlocked: 'Radar geblockt — Nebelwand.',
    recon: 'Aufklärer {area}: {result}',
    reconYes: 'mindestens ein Schiff.',
    reconNo: 'keine Schiffe.',
    torpedo: 'Torpedo läuft …',
    dive: 'U-Boot abgetaucht.',
    surface: 'U-Boot aufgetaucht.',
    smoke: 'Nebelwand gelegt.',
    repair: 'Notreparatur durchgeführt.',
    evaded: 'Kein Kontakt — das Ziel ist getaucht.',
    weatherChanged: 'Wetterumschwung: {weather}',
    extraTurn: 'Treffer — noch ein Schuss!',
  },

  result: {
    victory: 'Sieg',
    defeat: 'Niederlage',
    perfect: 'Perfektes Gefecht',
    accuracy: 'Trefferquote',
    shots: 'Schüsse',
    hits: 'Treffer',
    sunk: 'Versenkt',
    rounds: 'Runden',
    energySpent: 'Energie verbraucht',
    bestStreak: 'Längste Serie',
    coins: '+{n} Münzen',
    rematch: 'Revanche',
    toMenu: 'Zum Hauptmenü',
  },

  error: {
    notYourTurn: 'Du bist nicht am Zug.',
    alreadyTargeted: 'Dieses Feld hast du bereits beschossen.',
    offBoard: 'Ziel liegt außerhalb der Karte.',
    notBattlePhase: 'Das Gefecht läuft nicht.',
    notPlacementPhase: 'Die Aufstellung ist abgeschlossen.',
    alreadyReady: 'Flotte ist bereits aufgestellt.',
    gameFinished: 'Das Gefecht ist beendet.',
    tooManyGadgets: 'Zu viele Gadgets gewählt.',
    duplicateGadgets: 'Ein Gadget wurde doppelt gewählt.',
    wrongTargetCount: 'Falsche Anzahl Ziele.',
    duplicateTargets: 'Ziel doppelt gewählt.',
    abilityUnavailable: 'Fähigkeit nicht verfügbar.',
  },

  placementError: {
    offBoard: 'Das Schiff ragt über die Karte hinaus.',
    overlap: 'Schiffe dürfen sich nicht überlappen.',
    tooClose: 'Schiffe dürfen sich nicht berühren — auch nicht diagonal.',
    incompleteFleet: 'Es fehlen noch Schiffe.',
    wrongComposition: 'Die Flottenzusammenstellung stimmt nicht.',
    duplicateId: 'Schiffskennung doppelt vergeben.',
    tooManyMines: 'Zu viele Minen.',
    tooManyDecoys: 'Zu viele Täuschkörper.',
    overlappingLoadout: 'Zwei Objekte auf demselben Feld.',
    onOwnShip: 'Nicht auf dem eigenen Schiff platzieren.',
  },

  common: {
    back: 'Zurück',
    close: 'Schließen',
    confirm: 'Bestätigen',
    cancel: 'Abbrechen',
    sound: 'Ton',
    motion: 'Animationen',
    on: 'An',
    off: 'Aus',
  },

  online: {
    title: 'Online-Duell',
    subtitle: 'Gefecht gegen einen echten Gegner',

    connecting: 'Verbindung wird aufgebaut …',
    unavailable: 'Diese Version läuft ohne Serververbindung — nur Offline-Gefechte.',

    callSign: 'Rufzeichen',
    anonymousHint: 'Dieses Konto lebt nur in diesem Browser.',
    secureAccount: 'Konto sichern',
    secureAccountHint:
      'Mit Google verknüpfen — Fortschritt bleibt erhalten und gilt auf jedem Gerät.',
    linked: 'Konto gesichert',

    host: 'Gefecht eröffnen',
    hostDesc: 'Du bekommst einen Code, den dein Gegner eingibt.',
    hostAction: 'Eröffnen',
    listed: 'Öffentlich auflisten',
    listedHint: 'Sonst kommt nur herein, wer den Code kennt.',

    joinTitle: 'Gefecht beitreten',
    joinDesc: 'Code vom Gastgeber eingeben.',
    codeLabel: 'Beitrittscode',
    joinAction: 'Beitreten',

    openMatches: 'Offene Gefechte',
    noOpenMatches: 'Gerade wartet niemand. Eröffne selbst eines.',
    hostedBy: 'von {name}',

    waiting: 'Warte auf Gegner',
    waitingHint: 'Gib diesen Code weiter. Sobald jemand beitritt, geht es los.',
    yourCode: 'Dein Code',
    copy: 'Kopieren',
    copied: 'Kopiert',

    opponentOnline: 'Gegner verbunden',
    opponentAway: 'Gegner offline',
    waitingForOpponent: 'Gegner ist am Zug …',
    resolving: 'Auswertung läuft …',
    leave: 'Gefecht verlassen',

    signInFailed: 'Anmeldung fehlgeschlagen. Später erneut versuchen.',
    profileFailed: 'Profil konnte nicht geladen werden.',
    linkFailed: 'Verknüpfung fehlgeschlagen.',
    accountInUse: 'Dieses Google-Konto gehört bereits zu einem anderen Spielstand.',
    hostFailed: 'Gefecht konnte nicht eröffnet werden.',
    publishFailed: 'Zug konnte nicht übertragen werden.',
    disconnected: 'Keine Verbindung zum Gefecht.',
    desync: 'Die Clients sind auseinandergelaufen. Das Gefecht ist ungültig.',

    join: {
      notFound: 'Kein Gefecht mit diesem Code.',
      full: 'Dieses Gefecht ist bereits voll.',
      own: 'Das ist dein eigenes Gefecht.',
      failed: 'Beitritt fehlgeschlagen.',
    },
  },
} as const;

export type Dictionary = typeof de;

/** Looks up a dotted key, returning undefined when it does not exist. */
function lookup(key: string): string | undefined {
  let node: unknown = de;
  for (const part of key.split('.')) {
    if (typeof node !== 'object' || node === null || !(part in node)) return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === 'string' ? node : undefined;
}

/**
 * Resolves a dotted key like `ability.radar` and interpolates `{name}` slots.
 *
 * Interpolated values are themselves resolved if they look like keys. The
 * engine emits structured data — `{ ship: 'ship.cruiser' }` — because it must
 * not know what language the UI speaks; this is where that indirection is
 * unwound, so a log line reads "Kreuzer versenkt" rather than "ship.cruiser".
 */
export function t(key: string, values?: Record<string, string | number>): string {
  const template = lookup(key);
  // Showing the raw key beats showing nothing — a missing string should be an
  // obvious bug in the UI, not silently swallowed into an empty space.
  if (template === undefined) return key;
  if (!values) return template;

  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    if (!(name in values)) return match;
    const value = values[name];
    return typeof value === 'string' ? (lookup(value) ?? value) : String(value);
  });
}
