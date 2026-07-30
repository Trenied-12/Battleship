/**
 * Fleet commitment hashes.
 *
 * Without an authoritative server the defending client is the one that resolves
 * incoming shots — so it *could* lie ("miss") about its own board. A commitment
 * makes that lie detectable:
 *
 *   1. On placement, each player publishes  SHA-256(fleet ‖ salt)
 *   2. The fleet and salt themselves stay in `games/{id}/private/{uid}`
 *   3. At the end both are revealed and every client re-computes the hash
 *
 * A player who lied cannot produce a fleet that both matches their published
 * hash and explains the shots they resolved. The match is then marked invalid.
 *
 * This makes cheating PROVABLE, not IMPOSSIBLE — see ADR-004 for the honest
 * limits and the migration path to a Cloud Function referee.
 */

import type { CellIndex, PlacedShip } from '@/game/engine';

export interface FleetCommitment {
  hash: string;
  salt: string;
}

/** Canonical serialisation — two clients must hash byte-identical input. */
function canonicalise(
  fleet: PlacedShip[],
  mines: CellIndex[],
  decoys: CellIndex[],
): string {
  // Sorting is essential: placement order is a UI accident, not part of the
  // fleet's identity. Without it an honest player could fail their own check.
  const ships = fleet
    .map((s) => `${s.id}:${s.shipClass}:${s.origin}:${s.orientation}`)
    .sort()
    .join('|');
  return [ships, [...mines].sort((a, b) => a - b).join(','), [...decoys].sort((a, b) => a - b).join(',')].join('#');
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** A cryptographically random salt; a guessable one defeats the whole scheme. */
function makeSalt(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function commitFleet(
  fleet: PlacedShip[],
  mines: CellIndex[],
  decoys: CellIndex[],
): Promise<FleetCommitment> {
  const salt = makeSalt();
  const hash = await sha256Hex(`${canonicalise(fleet, mines, decoys)}::${salt}`);
  return { hash, salt };
}

/** Re-computes the hash from a revealed fleet and compares it. */
export async function verifyCommitment(
  commitment: string,
  fleet: PlacedShip[],
  mines: CellIndex[],
  decoys: CellIndex[],
  salt: string,
): Promise<boolean> {
  const hash = await sha256Hex(`${canonicalise(fleet, mines, decoys)}::${salt}`);
  return hash === commitment;
}
