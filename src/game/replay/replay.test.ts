/**
 * Replay tests.
 *
 * The property that matters: feeding a stored log back through the engine has
 * to land on exactly the state the match ended in. If that ever stops holding,
 * a replay becomes a plausible-looking fiction — which is worse than having no
 * replay feature at all.
 */

import { describe, expect, it } from 'vitest';
import {
  applyAction,
  autoPlaceFleet,
  autoPlaceLoadout,
  createGame,
  createRng,
  projectEffects,
  otherSlot,
  type GameState,
  type PlayerSlot,
} from '@/game/engine';
import { buildReplay, replayTo, type ReplayEntry } from './index';

/** Plays a full offline match, recording the log exactly as the store does. */
function playOffline(seed: number): { final: GameState; entries: ReplayEntry[] } {
  const rng = createRng(seed);
  let state = createGame({
    id: `replay-${seed}`,
    seed,
    players: [
      { id: 'a', displayName: 'A' },
      { id: 'b', displayName: 'B' },
    ],
  });

  const entries: ReplayEntry[] = [];

  function step(action: Parameters<typeof applyAction>[1]): void {
    const result = applyAction(state, action);
    expect(result.error).toBeUndefined();
    state = result.state;
    entries.push({ action });
  }

  for (const slot of [0, 1] as PlayerSlot[]) {
    const ships = autoPlaceFleet(rng, slot);
    const loadout = autoPlaceLoadout(rng, ships);
    step({
      type: 'placeFleet',
      player: slot,
      ships,
      mines: loadout.mines,
      decoys: loadout.decoys,
      gadgets: [],
    });
  }

  let guard = 0;
  while (state.phase !== 'finished' && guard++ < 400) {
    const slot = state.activePlayer;
    const marks = state.players[slot].intel.marks;
    let target = -1;
    for (let cell = 0; cell < 100; cell++) {
      if (!marks[cell]) {
        target = cell;
        break;
      }
    }
    if (target < 0) break;
    step({ type: 'fire', player: slot, cell: target });
  }

  return { final: state, entries };
}

describe('replay', () => {
  it('reproduces the final state exactly', () => {
    const { final, entries } = playOffline(2024);
    const replay = buildReplay(final, entries, {
      mode: 'offline',
      viewer: 0,
      finishedAt: 0,
    });

    const { state } = replayTo(replay, entries.length);

    expect(state.phase).toBe(final.phase);
    expect(state.winner).toBe(final.winner);
    expect(state.turn).toBe(final.turn);
    expect(state.round).toBe(final.round);
    expect(state.rng.cursor).toBe(final.rng.cursor);
    expect(state.weather).toEqual(final.weather);
    for (const slot of [0, 1] as PlayerSlot[]) {
      expect(state.players[slot].energy).toBe(final.players[slot].energy);
      expect(state.players[slot].intel.marks).toEqual(final.players[slot].intel.marks);
      expect(state.players[slot].stats).toEqual(final.players[slot].stats);
    }
  });

  it('is stable when scrubbed backwards', () => {
    const { final, entries } = playOffline(77);
    const replay = buildReplay(final, entries, {
      mode: 'offline',
      viewer: 0,
      finishedAt: 0,
    });

    const mid = Math.floor(entries.length / 2);
    const forwards = replayTo(replay, mid).state;
    // Jump to the end and come back — the same step must give the same state.
    replayTo(replay, entries.length);
    const backwards = replayTo(replay, mid).state;

    expect(backwards.turn).toBe(forwards.turn);
    expect(backwards.players[0].intel.marks).toEqual(forwards.players[0].intel.marks);
    expect(backwards.rng.cursor).toBe(forwards.rng.cursor);
  });

  it('stops at step zero with an untouched board', () => {
    const { final, entries } = playOffline(5);
    const replay = buildReplay(final, entries, {
      mode: 'offline',
      viewer: 0,
      finishedAt: 0,
    });

    const { state } = replayTo(replay, 0);
    expect(state.phase).toBe('placement');
    expect(state.players[0].ships).toEqual([]);
  });

  it('replays an online log from the resolutions alone', () => {
    // The online case: this client never held the enemy fleet, so the recording
    // has to carry the answers. Built here the same way the store does.
    const seed = 313;
    const layout = createRng(seed ^ 0xfeed);
    const fleets = [0, 1].map((slot) => {
      const ships = autoPlaceFleet(layout, slot as PlayerSlot);
      return { ships, ...autoPlaceLoadout(layout, ships) };
    });

    const config = {
      id: 'online-replay',
      seed,
      players: [
        { id: 'a', displayName: 'A' },
        { id: 'b', displayName: 'B' },
      ] as [{ id: string; displayName: string }, { id: string; displayName: string }],
    };

    // Two states: one per client, each holding only its own fleet.
    const clients = [createGame(config), createGame(config)];
    const entries: ReplayEntry[] = [];

    for (const slot of [0, 1] as PlayerSlot[]) {
      for (const viewer of [0, 1] as PlayerSlot[]) {
        const action =
          viewer === slot
            ? ({
                type: 'placeFleet' as const,
                player: slot,
                ships: fleets[slot].ships,
                mines: fleets[slot].mines,
                decoys: fleets[slot].decoys,
                gadgets: [],
              })
            : ({
                type: 'placeFleetHidden' as const,
                player: slot,
                gadgets: [],
                commitment: 'x',
              });
        const result = applyAction(clients[viewer], action);
        expect(result.error).toBeUndefined();
        clients[viewer] = result.state;
        // Only slot 0's recording is kept, so only its view is logged.
        if (viewer === 0) entries.push({ action });
      }
    }

    // Slot 0 fires; slot 1 resolves and answers.
    let guard = 0;
    while (clients[0].phase !== 'finished' && guard++ < 300) {
      const actor = clients[0].activePlayer;
      const marks = clients[actor].players[actor].intel.marks;
      let cell = -1;
      for (let c = 0; c < 100; c++) {
        if (!marks[c]) {
          cell = c;
          break;
        }
      }
      if (cell < 0) break;

      const action = { type: 'fire' as const, player: actor, cell };
      const resolver = otherSlot(actor);
      const authoritative = applyAction(clients[resolver], action, { trusted: true });
      expect(authoritative.error).toBeUndefined();
      clients[resolver] = authoritative.state;

      const resolution = projectEffects(authoritative.resolution, actor);
      const mirrored = applyAction(clients[actor], action, {
        resolution,
        rngCursor: authoritative.rngCursor,
      });
      expect(mirrored.error).toBeUndefined();
      clients[actor] = mirrored.state;

      // Slot 0's client records what IT applied: its own moves with the
      // answer it received, and the opponent's moves it resolved itself.
      entries.push(
        actor === 0
          ? { action, resolution, rngCursor: authoritative.rngCursor }
          : { action },
      );
    }

    const replay = buildReplay(clients[0], entries, {
      mode: 'online',
      viewer: 0,
      finishedAt: 0,
    });
    const { state } = replayTo(replay, entries.length);

    expect(state.phase).toBe(clients[0].phase);
    expect(state.winner).toBe(clients[0].winner);
    expect(state.players[0].intel.marks).toEqual(clients[0].players[0].intel.marks);
    expect(state.players[1].intel.marks).toEqual(clients[0].players[1].intel.marks);
  });
});
