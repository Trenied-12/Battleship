/**
 * Commitment tests.
 *
 * The failure mode these guard against is subtle and expensive: if hashing is
 * order-sensitive, an honest player fails their own verification at the end of
 * a match and gets flagged as a cheat. That must never happen.
 */

import { describe, expect, it } from 'vitest';
import { commitFleet, verifyCommitment } from './commitment';
import { autoPlaceFleet, autoPlaceLoadout, createRng } from '@/game/engine';

function sampleFleet(seed = 42) {
  const rng = createRng(seed);
  const fleet = autoPlaceFleet(rng, 0);
  const loadout = autoPlaceLoadout(rng, fleet);
  return { fleet, ...loadout };
}

describe('fleet commitment', () => {
  it('verifies a fleet against its own commitment', async () => {
    const { fleet, mines, decoys } = sampleFleet();
    const { hash, salt } = await commitFleet(fleet, mines, decoys);
    await expect(verifyCommitment(hash, fleet, mines, decoys, salt)).resolves.toBe(true);
  });

  it('is independent of the order ships were placed in', async () => {
    const { fleet, mines, decoys } = sampleFleet();
    const { hash, salt } = await commitFleet(fleet, mines, decoys);

    const shuffled = [...fleet].reverse();
    const shuffledMines = [...mines].reverse();
    await expect(
      verifyCommitment(hash, shuffled, shuffledMines, decoys, salt),
    ).resolves.toBe(true);
  });

  it('rejects a fleet that was moved after committing', async () => {
    const { fleet, mines, decoys } = sampleFleet();
    const { hash, salt } = await commitFleet(fleet, mines, decoys);

    const moved = fleet.map((s, i) =>
      i === 0 ? { ...s, origin: (s.origin + 3) % 100 } : s,
    );
    await expect(verifyCommitment(hash, moved, mines, decoys, salt)).resolves.toBe(false);
  });

  it('rejects a relocated mine', async () => {
    const { fleet, mines, decoys } = sampleFleet();
    const { hash, salt } = await commitFleet(fleet, mines, decoys);
    const movedMines = mines.map((m, i) => (i === 0 ? (m + 7) % 100 : m));
    await expect(
      verifyCommitment(hash, fleet, movedMines, decoys, salt),
    ).resolves.toBe(false);
  });

  it('rejects the right fleet with the wrong salt', async () => {
    const { fleet, mines, decoys } = sampleFleet();
    const { hash } = await commitFleet(fleet, mines, decoys);
    await expect(
      verifyCommitment(hash, fleet, mines, decoys, 'deadbeef'),
    ).resolves.toBe(false);
  });

  it('uses a fresh salt every time, so identical fleets do not collide', async () => {
    const { fleet, mines, decoys } = sampleFleet();
    const a = await commitFleet(fleet, mines, decoys);
    const b = await commitFleet(fleet, mines, decoys);
    expect(a.salt).not.toBe(b.salt);
    // Same fleet, different hash — an observer cannot tell they are the same.
    expect(a.hash).not.toBe(b.hash);
  });
});
