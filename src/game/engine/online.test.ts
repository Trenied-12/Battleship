/**
 * Two-client tests for the online resolution protocol.
 *
 * Everything here simulates the situation that cannot be reproduced with a
 * single game state: two machines, each holding one real fleet and one phantom,
 * exchanging nothing but actions and resolutions.
 *
 * These are the tests that catch a desync. A desync is the worst class of bug
 * this project can have — it does not throw, it does not log, it just quietly
 * shows two players different games until one of them sinks a ship the other
 * still sees floating.
 */

import { describe, expect, it } from 'vitest';
import { applyAction } from './reducer';
import { createGame, otherSlot } from './state';
import { autoPlaceFleet, autoPlaceLoadout } from './placement';
import { shipCells } from './board';
import { SHIP_SIZES } from './constants';
import { createRng } from './rng';
import { projectEffects } from './projection';
import type { GameAction, GameState, PlacedShip, PlayerSlot } from './types';

interface Client {
  slot: PlayerSlot;
  state: GameState;
}

/**
 * Two clients that have both placed a fleet — each knowing only its own.
 *
 * Note what never happens here: neither client is ever handed the other's
 * `PlacedShip[]`. That is the whole point, and it is why the setup is a little
 * more ceremonious than in the single-state tests.
 */
function twoClients(seed = 4711): {
  clients: [Client, Client];
  fleets: [PlacedShip[], PlacedShip[]];
} {
  const layoutRng = createRng(seed ^ 0xfeed);
  const fleets = [0, 1].map((slot) => {
    const ships = autoPlaceFleet(layoutRng, slot as PlayerSlot);
    return { ships, ...autoPlaceLoadout(layoutRng, ships) };
  });

  const config = {
    id: 'online-test',
    seed,
    players: [
      { id: 'a', displayName: 'A' },
      { id: 'b', displayName: 'B' },
    ] as const,
  };

  const clients: [Client, Client] = [
    { slot: 0, state: createGame({ ...config, players: [...config.players] }) },
    { slot: 1, state: createGame({ ...config, players: [...config.players] }) },
  ];

  // Both clients walk the same log in the same order; each substitutes the real
  // placement for its own slot and the hidden one for the opponent.
  for (const slot of [0, 1] as PlayerSlot[]) {
    for (const client of clients) {
      const action: GameAction =
        client.slot === slot
          ? {
              type: 'placeFleet',
              player: slot,
              ships: fleets[slot].ships,
              mines: fleets[slot].mines,
              decoys: fleets[slot].decoys,
              gadgets: [],
            }
          : {
              type: 'placeFleetHidden',
              player: slot,
              gadgets: [],
              commitment: `hash-of-${slot}`,
            };

      const result = applyAction(client.state, action);
      expect(result.error).toBeUndefined();
      client.state = result.state;
    }
  }

  return { clients, fleets: [fleets[0].ships, fleets[1].ships] };
}

/**
 * Runs one action through the protocol.
 *
 * The client that owns the targeted board resolves with real data; the other
 * one receives the projected effects and mirrors them. Exactly what the network
 * layer will do, minus Firestore.
 */
function play(clients: [Client, Client], action: GameAction): void {
  const actor = action.player;
  const resolver = clients[otherSlot(actor)];

  const authoritative = applyAction(resolver.state, action, { trusted: true });
  expect(authoritative.error).toBeUndefined();
  resolver.state = authoritative.state;

  const mirrored = applyAction(clients[actor].state, action, {
    // Projected, not raw: a decoy must reach the attacker disguised as a hit.
    resolution: projectEffects(authoritative.resolution, actor),
    rngCursor: authoritative.rngCursor,
  });
  expect(mirrored.error).toBeUndefined();
  clients[actor].state = mirrored.state;
}

/** Everything both clients must agree on, or the match has split in two. */
function expectAgreement([a, b]: [Client, Client]): void {
  const x = a.state;
  const y = b.state;

  expect(y.phase).toBe(x.phase);
  expect(y.activePlayer).toBe(x.activePlayer);
  expect(y.turn).toBe(x.turn);
  expect(y.round).toBe(x.round);
  expect(y.winner).toBe(x.winner);
  expect(y.weather).toEqual(x.weather);
  // Same stream position — otherwise the next weather roll differs.
  expect(y.rng.cursor).toBe(x.rng.cursor);

  for (const slot of [0, 1] as PlayerSlot[]) {
    expect(y.players[slot].energy).toBe(x.players[slot].energy);
    expect(y.players[slot].intel.marks).toEqual(x.players[slot].intel.marks);
    expect(sunkIds(y, slot)).toEqual(sunkIds(x, slot));
  }
}

function sunkIds(state: GameState, slot: PlayerSlot): string[] {
  return state.players[slot].ships
    .filter((s) => s.sunk)
    .map((s) => s.id)
    .sort();
}

/** The first cell this player has not fired at yet. */
function nextTarget(client: Client): number {
  const marks = client.state.players[client.slot].intel.marks;
  for (let cell = 0; cell < 100; cell++) if (!marks[cell]) return cell;
  throw new Error('board exhausted');
}

/** Plays a whole match out with plain shots, asserting agreement every move. */
function playToTheEnd(clients: [Client, Client]): number {
  let moves = 0;
  while (clients[0].state.phase !== 'finished' && moves < 400) {
    const actor = clients[0].state.activePlayer;
    play(clients, { type: 'fire', player: actor, cell: nextTarget(clients[actor]) });
    expectAgreement(clients);
    moves += 1;
  }
  return moves;
}

describe('online resolution', () => {
  it('keeps both clients on the same state for a whole match', () => {
    const { clients } = twoClients();

    const moves = playToTheEnd(clients);

    expect(moves).toBeLessThan(400);
    expect(clients[0].state.phase).toBe('finished');
    expect(clients[1].state.phase).toBe('finished');
    expect(clients[0].state.winner).toBe(clients[1].state.winner);
    expect(clients[0].state.endReason).toBe('fleetDestroyed');
  });

  it('never puts the enemy fleet on the wrong machine', () => {
    const { clients, fleets } = twoClients();
    playToTheEnd(clients);

    for (const client of clients) {
      const enemy = client.state.players[otherSlot(client.slot)];
      const realCells = new Set(
        // Recomputed from the placement, not read off the phantom, so the
        // assertion cannot be satisfied by the very bug it looks for.
        fleets[otherSlot(client.slot)].flatMap((ship) =>
          shipCells(ship.origin, SHIP_SIZES[ship.shipClass], ship.orientation),
        ),
      );

      // Mines and decoys are never transmitted at all.
      expect(enemy.mines).toEqual([]);
      expect(enemy.decoys).toEqual([]);

      for (const ship of enemy.ships) {
        if (ship.sunk) {
          // A sunk hull is public in every version of this game.
          expect(ship.cells.length).toBe(ship.size);
          for (const cell of ship.cells) expect(realCells.has(cell)).toBe(true);
        } else {
          // Anything still afloat must be positionally unknown.
          expect(ship.cells).toEqual([]);
        }
      }
    }
  });

  it('reveals a sunk ship identically on both sides', () => {
    const { clients } = twoClients();
    playToTheEnd(clients);

    // Every ship is down by the end of a match played to exhaustion, so both
    // sides must now hold byte-identical hulls for the loser's fleet.
    const loser = otherSlot(clients[0].state.winner!);
    const fromWinner = clients[clients[0].state.winner!].state.players[loser].ships;
    const fromLoser = clients[loser].state.players[loser].ships;

    for (const ship of fromLoser) {
      const mirrored = fromWinner.find((s) => s.id === ship.id)!;
      expect(mirrored.sunk).toBe(ship.sunk);
      expect([...mirrored.cells].sort((p, q) => p - q)).toEqual(
        [...ship.cells].sort((p, q) => p - q),
      );
    }
  });

  it('rejects an action the acting client validated away', () => {
    const { clients } = twoClients();

    // Firing out of turn must still be refused locally — `trusted` only ever
    // applies to actions that arrived from the other side.
    const notYourTurn = applyAction(clients[0].state, {
      type: 'fire',
      player: 1,
      cell: 0,
    });
    expect(notYourTurn.ok).toBe(false);
    expect(notYourTurn.error).toBe('error.notYourTurn');
  });
});
