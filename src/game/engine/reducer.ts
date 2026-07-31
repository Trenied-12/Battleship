/**
 * `applyAction` — the single entry point into the rules of Battleship 2.0.
 *
 * Pure: same state + same action always yields the same result, because every
 * random decision goes through the seeded RNG carried inside the state. This is
 * what lets two clients stay in sync and a replay be truthful (ADR-001).
 *
 * Never mutate the state you pass in; the function clones first and returns the
 * new one.
 */

import { checkAbility, getAbility } from '../content/abilities';
import { getWeather } from '../content/weather';
import { fleetDestroyed, isResolved, type AbilityContext } from './combat';
import {
  ENERGY_MAX,
  ENERGY_PER_TURN,
  EXTRA_TURN_ON_HIT,
  GADGET_LOADOUT_SIZE,
  MINES_PER_PLAYER,
  DECOYS_PER_PLAYER,
  WEATHER_DURATION_ROUNDS,
  WEATHER_INTERVAL_ROUNDS,
} from './constants';
import { isOnBoard } from './board';
import { logFromEffects } from './logging';
import {
  hydrateShip,
  validateFleet,
  validateLoadoutCells,
} from './placement';
import { applyResolution, phantomFleet } from './resolution';
import { pickWeighted } from './rng';
import { cloneState, otherSlot } from './state';
import type {
  ActionResult,
  ApplyOptions,
  Effect,
  GameAction,
  GameState,
  LogEntry,
  PlayerSlot,
} from './types';
import { WEATHER_WEIGHTS } from './constants';

function reject(state: GameState, error: string): ActionResult {
  return {
    ok: false,
    state,
    effects: [],
    resolution: [],
    rngCursor: state.rng.cursor,
    error,
  };
}

/** What an online client needs to hand the other side, filled in as we go. */
interface Authoritative {
  resolution: Effect[];
  rngCursor: number;
}

function log(state: GameState, entry: Omit<LogEntry, 'turn' | 'round'>): void {
  state.log.push({ ...entry, turn: state.turn, round: state.round });
}

// ─────────────────────────────────────────────────────────────────────────────
// Turn and round bookkeeping
// ─────────────────────────────────────────────────────────────────────────────

/** Grants income and clears expired states for the player about to act. */
function beginTurn(state: GameState, slot: PlayerSlot, effects: Effect[]): void {
  const player = state.players[slot];

  const before = player.energy;
  player.energy = Math.min(ENERGY_MAX, player.energy + ENERGY_PER_TURN);

  // rapidCharge: an extra unit every third round.
  if (player.gadgets.includes('rapidCharge') && state.round % 3 === 0) {
    player.energy = Math.min(ENERGY_MAX, player.energy + 1);
  }

  const gained = player.energy - before;
  if (gained > 0) {
    effects.push({ kind: 'energy', player: slot, delta: gained, reason: 'turn' });
  }

  getWeather(state.weather.current).onTurnStart?.(state, slot, effects);

  // Submarines that have run out of air surface again.
  for (const ship of player.ships) {
    if (ship.submergedUntil !== null && state.round >= ship.submergedUntil) {
      ship.submergedUntil = null;
      effects.push({ kind: 'surface', owner: slot, shipId: ship.id });
    }
  }

  player.fogZones = player.fogZones.filter((zone) => state.round < zone.until);
}

/** Weather expiry and the five-round roll. Only ever called on a round change. */
function updateWeather(state: GameState, effects: Effect[]): void {
  if (state.weather.current !== 'clear' && state.round >= state.weather.until) {
    state.weather.current = 'clear';
    state.weather.until = Infinity;
    effects.push({ kind: 'weather', weather: 'clear', until: Infinity });
  }

  if (state.round < state.weather.nextRollRound) return;

  const rolled = pickWeighted(state.rng, WEATHER_WEIGHTS);
  state.weather.nextRollRound = state.round + WEATHER_INTERVAL_ROUNDS;

  if (rolled === 'clear') {
    state.weather.current = 'clear';
    state.weather.until = Infinity;
    return;
  }

  state.weather.current = rolled;
  state.weather.until = state.round + WEATHER_DURATION_ROUNDS;
  effects.push({ kind: 'weather', weather: rolled, until: state.weather.until });
  log(state, { player: state.activePlayer, key: `weather.${rolled}`, tone: 'system' });

  getWeather(rolled).onApply?.(state, effects, state.rng);
}

/** Hands control to the opponent, rolling the round over when it wraps to slot 0. */
function advanceTurn(state: GameState, effects: Effect[]): void {
  const next = otherSlot(state.activePlayer);
  state.activePlayer = next;

  if (next === 0) {
    state.round += 1;
    updateWeather(state, effects);
  }

  beginTurn(state, next, effects);
  effects.push({ kind: 'turnChanged', player: next, round: state.round });
}

/** Ends the match if the defender has nothing left afloat. */
function checkVictory(
  state: GameState,
  attacker: PlayerSlot,
  effects: Effect[],
): boolean {
  if (!fleetDestroyed(state.players[otherSlot(attacker)])) return false;

  state.phase = 'finished';
  state.winner = attacker;
  state.endReason = 'fleetDestroyed';
  effects.push({ kind: 'gameOver', winner: attacker, reason: 'fleetDestroyed' });
  log(state, {
    player: attacker,
    key: 'log.victory',
    values: { player: state.players[attacker].displayName },
    tone: 'good',
  });
  return true;
}

// ─────────────────────────────────────────────────────────────────────────────
// Action handlers
// ─────────────────────────────────────────────────────────────────────────────

function handlePlaceFleet(
  state: GameState,
  action: Extract<GameAction, { type: 'placeFleet' }>,
  effects: Effect[],
): ActionResult | null {
  if (state.phase !== 'placement') return reject(state, 'error.notPlacementPhase');

  const player = state.players[action.player];
  if (player.ready) return reject(state, 'error.alreadyReady');

  const fleetCheck = validateFleet(action.ships);
  if (!fleetCheck.valid) return reject(state, fleetCheck.error!);

  if (action.gadgets.length > GADGET_LOADOUT_SIZE) {
    return reject(state, 'error.tooManyGadgets');
  }
  if (new Set(action.gadgets).size !== action.gadgets.length) {
    return reject(state, 'error.duplicateGadgets');
  }

  // Gadgets are read before validating mines/decoys because two of them raise
  // the allowance.
  player.gadgets = action.gadgets.slice();
  const maxMines = MINES_PER_PLAYER + (player.gadgets.includes('extraMine') ? 1 : 0);
  const maxDecoys = DECOYS_PER_PLAYER + (player.gadgets.includes('extraDecoy') ? 1 : 0);

  const loadoutCheck = validateLoadoutCells(
    action.ships,
    action.mines,
    action.decoys,
    maxMines,
    maxDecoys,
  );
  if (!loadoutCheck.valid) {
    player.gadgets = [];
    return reject(state, loadoutCheck.error!);
  }

  player.ships = action.ships.map(hydrateShip);
  player.mines = action.mines.slice();
  player.decoys = action.decoys.slice();
  player.ready = true;

  log(state, {
    player: action.player,
    key: 'log.fleetReady',
    values: { player: player.displayName },
    tone: 'system',
  });

  startBattleIfReady(state, effects);
  return null;
}

/**
 * Online counterpart to `placeFleet`: the opponent is ready, and that is all we
 * are entitled to know. Seats a phantom fleet so ship counts, victory checks
 * and the fleet panel work without a single position crossing the wire.
 */
function handlePlaceFleetHidden(
  state: GameState,
  action: Extract<GameAction, { type: 'placeFleetHidden' }>,
  effects: Effect[],
): ActionResult | null {
  if (state.phase !== 'placement') return reject(state, 'error.notPlacementPhase');

  const player = state.players[action.player];
  if (player.ready) return reject(state, 'error.alreadyReady');
  if (action.gadgets.length > GADGET_LOADOUT_SIZE) {
    return reject(state, 'error.tooManyGadgets');
  }

  player.gadgets = action.gadgets.slice();
  player.ships = phantomFleet(action.player);
  // Mines and decoys stay empty on purpose: we learn about them the only way
  // we are allowed to — by walking into one.
  player.ready = true;

  log(state, {
    player: action.player,
    key: 'log.fleetReady',
    values: { player: player.displayName },
    tone: 'system',
  });

  startBattleIfReady(state, effects);
  return null;
}

/** Both fleets in the water — the battle begins. */
function startBattleIfReady(state: GameState, effects: Effect[]): void {
  if (!state.players.every((p) => p.ready)) return;

  state.phase = 'battle';
  state.activePlayer = 0;
  state.round = 1;
  beginTurn(state, 0, effects);
  effects.push({ kind: 'turnChanged', player: 0, round: 1 });
  log(state, { player: 0, key: 'log.battleStart', tone: 'system' });
}

function handleAttackOrAbility(
  state: GameState,
  action: Extract<GameAction, { type: 'fire' | 'useAbility' }>,
  effects: Effect[],
  options: ApplyOptions,
  out: Authoritative,
): ActionResult | null {
  if (state.phase !== 'battle') return reject(state, 'error.notBattlePhase');
  if (state.activePlayer !== action.player) return reject(state, 'error.notYourTurn');

  const abilityId = action.type === 'fire' ? 'shot' : action.ability;
  const target = action.type === 'fire' ? { cell: action.cell } : action.target;
  const ability = getAbility(abilityId);

  const attacker = state.players[action.player];
  const defender = state.players[otherSlot(action.player)];

  /*
   * The ability writes into its own array rather than straight into `effects`.
   * That is what lets an online client hand the opponent exactly the effects
   * the ability produced, without the surrounding energy and turn bookkeeping
   * that the other side derives for itself anyway.
   */
  const produced: Effect[] = [];

  const ctx: AbilityContext = {
    state,
    attacker,
    defender,
    slot: action.player,
    rng: state.rng,
    effects: produced,
    turnEnded: false,
    earnedExtraTurn: false,
  };

  if (!options.trusted) {
    const usable = checkAbility(abilityId, ctx);
    if (!usable.ok) return reject(state, usable.reason ?? 'error.abilityUnavailable');

    const targetError = validateTarget(ability.targeting, target, ctx, abilityId);
    if (targetError) return reject(state, targetError);
  }

  // Pay first: an ability that fizzles still consumed the charge.
  const cost = ability.cost(ctx);
  attacker.energy -= cost;
  attacker.stats.energySpent += cost;
  if (cost > 0) {
    effects.push({ kind: 'energy', player: action.player, delta: -cost, reason: abilityId });
  }
  attacker.stats.abilitiesUsed[abilityId] =
    (attacker.stats.abilitiesUsed[abilityId] ?? 0) + 1;

  // Runs on both paths — see AbilityDefinition.commit.
  ability.commit?.(ctx, target);

  if (options.resolution) {
    applyResolution(ctx, options.resolution, {
      canEarnExtraTurn: abilityId === 'shot',
      target,
    });
  } else {
    ability.resolve(ctx, target);
  }

  // Adopt the resolver's stream position, so the weather roll a few rounds from
  // now draws the same numbers on both machines.
  if (options.rngCursor !== undefined) state.rng.cursor = options.rngCursor;

  effects.push(...produced);
  out.resolution.push(...produced);
  out.rngCursor = state.rng.cursor;

  state.turn += 1;

  if (checkVictory(state, action.player, effects)) return null;

  const endsTurn = ability.endsTurn || ctx.turnEnded;
  if (!endsTurn) return null; // intel: the player keeps the turn

  if (EXTRA_TURN_ON_HIT && ctx.earnedExtraTurn && !ctx.turnEnded) {
    effects.push({ kind: 'extraTurn', player: action.player });
    return null;
  }

  advanceTurn(state, effects);
  return null;
}

/** Rejects malformed aim before any state is touched. */
function validateTarget(
  targeting: string,
  target: GameAction extends never ? never : { cell?: number; cells?: number[]; shipId?: string },
  ctx: AbilityContext,
  abilityId: string,
): string | null {
  if (targeting === 'ownShip') {
    // The ability itself falls back to a sensible ship, so an absent id is fine.
    return null;
  }

  if (targeting === 'multi') {
    const cells = target.cells ?? [];
    const def = getAbility(abilityId as never);
    if (cells.length !== (def.targetCount ?? cells.length)) {
      return 'error.wrongTargetCount';
    }
    if (cells.some((c) => !isOnBoard(c))) return 'error.offBoard';
    if (new Set(cells).size !== cells.length) return 'error.duplicateTargets';
    return null;
  }

  if (target.cell === undefined || !isOnBoard(target.cell)) {
    return 'error.offBoard';
  }

  // Wasting a free shot on water you already cleared is always a misclick.
  if (abilityId === 'shot' && isResolved(ctx.attacker, target.cell)) {
    return 'error.alreadyTargeted';
  }

  return null;
}

function handleResign(
  state: GameState,
  action: Extract<GameAction, { type: 'resign' }>,
  effects: Effect[],
): ActionResult | null {
  if (state.phase === 'finished') return reject(state, 'error.gameFinished');

  const winner = otherSlot(action.player);
  state.phase = 'finished';
  state.winner = winner;
  state.endReason = 'resign';
  effects.push({ kind: 'gameOver', winner, reason: 'resign' });
  log(state, {
    player: action.player,
    key: 'log.resigned',
    values: { player: state.players[action.player].displayName },
    tone: 'bad',
  });
  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Entry point
// ─────────────────────────────────────────────────────────────────────────────

export function applyAction(
  state: GameState,
  action: GameAction,
  options: ApplyOptions = {},
): ActionResult {
  if (state.phase === 'finished' && action.type !== 'resign') {
    return reject(state, 'error.gameFinished');
  }

  const draft = cloneState(state);
  const effects: Effect[] = [];
  const out: Authoritative = { resolution: [], rngCursor: draft.rng.cursor };

  let rejection: ActionResult | null = null;
  switch (action.type) {
    case 'placeFleet':
      rejection = handlePlaceFleet(draft, action, effects);
      break;
    case 'placeFleetHidden':
      rejection = handlePlaceFleetHidden(draft, action, effects);
      break;
    case 'fire':
    case 'useAbility':
      rejection = handleAttackOrAbility(draft, action, effects, options, out);
      break;
    case 'resign':
      rejection = handleResign(draft, action, effects);
      break;
  }

  // A rejection carries the ORIGINAL state — the draft is discarded untouched.
  if (rejection) return rejection;

  // Derive the battle log from what actually happened. Done once, at the very
  // end, so it also covers effects raised after resolution (extra turns, the
  // weather roll that a turn change triggers).
  logFromEffects(draft, effects);

  return {
    ok: true,
    state: draft,
    effects,
    resolution: out.resolution,
    rngCursor: out.rngCursor,
  };
}

/** Convenience for replays and tests: fold a whole action log into a state. */
export function applyAll(
  state: GameState,
  actions: GameAction[],
): { state: GameState; effects: Effect[][] } {
  let current = state;
  const effects: Effect[][] = [];
  for (const action of actions) {
    const result = applyAction(current, action);
    if (!result.ok) {
      throw new Error(`Replay diverged at turn ${current.turn}: ${result.error}`);
    }
    current = result.state;
    effects.push(result.effects);
  }
  return { state: current, effects };
}
