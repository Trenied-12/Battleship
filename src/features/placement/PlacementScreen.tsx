/**
 * Fleet placement.
 *
 * Three steps in one screen — ships, then mines, then decoys — because they
 * share the same board and switching screens would lose the spatial context
 * that makes mine placement a real decision.
 *
 * Legality is checked by `canPlaceShip` from the engine, never re-derived here.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  autoPlaceFleet,
  autoPlaceLoadout,
  canPlaceShip,
  createRng,
  fleetSlots,
  makeShipId,
  randomSeed,
  shipCells,
  MINES_PER_PLAYER,
  DECOYS_PER_PLAYER,
  SHIP_SIZES,
  type CellIndex,
  type Orientation,
  type PlacedShip,
} from '@/game/engine';
import { t } from '@/i18n/de';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/Button';
import { Board, type CellVisual } from '@/features/battle/Board';
import { useMatchStore } from '@/stores/matchStore';

type Step = 'ships' | 'mines' | 'decoys';

export function PlacementScreen({ onBack }: { onBack: () => void }) {
  const submitFleet = useMatchStore((s) => s.submitFleet);
  const gadgets = useMatchStore((s) => s.state?.players[0].gadgets ?? []);

  const maxMines = MINES_PER_PLAYER + (gadgets.includes('extraMine') ? 1 : 0);
  const maxDecoys = DECOYS_PER_PLAYER + (gadgets.includes('extraDecoy') ? 1 : 0);

  const [ships, setShips] = useState<PlacedShip[]>([]);
  const [mines, setMines] = useState<CellIndex[]>([]);
  const [decoys, setDecoys] = useState<CellIndex[]>([]);
  const [orientation, setOrientation] = useState<Orientation>('h');
  const [hover, setHover] = useState<CellIndex | null>(null);
  const [error, setError] = useState<string | null>(null);

  const slots = useMemo(() => fleetSlots(), []);
  const placedIds = new Set(ships.map((s) => s.id));
  const nextSlot = slots.find((s) => !placedIds.has(makeShipId(0, s.shipClass, s.index)));

  const step: Step =
    nextSlot !== undefined ? 'ships' : mines.length < maxMines ? 'mines' : 'decoys';

  // R rotates — the single most-used control on this screen.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key.toLowerCase() === 'r') {
        setOrientation((o) => (o === 'h' ? 'v' : 'h'));
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const occupied = useMemo(() => {
    const map = new Map<CellIndex, PlacedShip>();
    for (const ship of ships) {
      for (const cell of shipCells(ship.origin, SHIP_SIZES[ship.shipClass], ship.orientation)) {
        map.set(cell, ship);
      }
    }
    return map;
  }, [ships]);

  const handleCell = useCallback(
    (cell: CellIndex) => {
      setError(null);

      if (step === 'ships') {
        // Clicking a placed ship picks it back up — no separate delete mode.
        const existing = occupied.get(cell);
        if (existing) {
          setShips((current) => current.filter((s) => s.id !== existing.id));
          return;
        }
        if (!nextSlot) return;

        const check = canPlaceShip(cell, nextSlot.shipClass, orientation, ships);
        if (!check.valid) {
          setError(check.error!);
          return;
        }
        setShips((current) => [
          ...current,
          {
            id: makeShipId(0, nextSlot.shipClass, nextSlot.index),
            shipClass: nextSlot.shipClass,
            origin: cell,
            orientation,
          },
        ]);
        return;
      }

      if (occupied.has(cell)) {
        setError('placement.onOwnShip');
        return;
      }

      if (step === 'mines') {
        if (decoys.includes(cell)) return;
        setMines((current) =>
          current.includes(cell)
            ? current.filter((c) => c !== cell)
            : current.length < maxMines
              ? [...current, cell]
              : current,
        );
        return;
      }

      if (mines.includes(cell)) return;
      setDecoys((current) =>
        current.includes(cell)
          ? current.filter((c) => c !== cell)
          : current.length < maxDecoys
            ? [...current, cell]
            : current,
      );
    },
    [step, occupied, nextSlot, orientation, ships, mines, decoys, maxMines, maxDecoys],
  );

  function randomise() {
    const rng = createRng(randomSeed());
    const fleet = autoPlaceFleet(rng, 0);
    const loadout = autoPlaceLoadout(rng, fleet, maxMines, maxDecoys);
    setShips(fleet);
    setMines(loadout.mines);
    setDecoys(loadout.decoys);
    setError(null);
  }

  function clear() {
    setShips([]);
    setMines([]);
    setDecoys([]);
    setError(null);
  }

  // ── Board rendering ────────────────────────────────────────────────
  const cells: Record<CellIndex, CellVisual> = {};
  for (const [cell] of occupied) cells[cell] = 'ship';
  for (const cell of mines) cells[cell] = 'mine';
  for (const cell of decoys) cells[cell] = 'decoy';

  const preview = useMemo(() => {
    if (hover === null) return [];
    if (step !== 'ships' || !nextSlot) return [hover];
    const cellsForShip = shipCells(hover, nextSlot.size, orientation);
    return cellsForShip.length > 0 ? cellsForShip : [hover];
  }, [hover, step, nextSlot, orientation]);

  const previewValid =
    step !== 'ships' ||
    !nextSlot ||
    hover === null ||
    canPlaceShip(hover, nextSlot.shipClass, orientation, ships).valid;

  const complete = ships.length === slots.length && mines.length === maxMines;

  return (
    <div className="mx-auto flex min-h-full w-full max-w-5xl flex-col gap-4 p-4 lg:p-6">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold uppercase tracking-[0.16em] text-sonar">
            {t('placement.title')}
          </h1>
          <p className="text-xs text-ink-dim">{t('placement.subtitle')}</p>
        </div>
        <Button variant="ghost" size="sm" onClick={onBack}>
          {t('common.back')}
        </Button>
      </header>

      <StepIndicator step={step} />

      <div className="grid gap-4 lg:grid-cols-[1fr_16rem]">
        <div>
          <Board
            label={t('placement.title')}
            cells={cells}
            preview={previewValid ? preview : []}
            selected={previewValid ? [] : preview}
            interactive
            onCellClick={handleCell}
            onCellHover={setHover}
          />

          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              size="sm"
              variant={orientation === 'h' ? 'primary' : 'plate'}
              onClick={() => setOrientation('h')}
              disabled={step !== 'ships'}
            >
              ↔ Waagerecht
            </Button>
            <Button
              size="sm"
              variant={orientation === 'v' ? 'primary' : 'plate'}
              onClick={() => setOrientation('v')}
              disabled={step !== 'ships'}
            >
              ↕ Senkrecht
            </Button>
            <span className="self-center text-[0.65rem] text-ink-faint">
              {t('placement.rotateHint')}
            </span>
            <div className="ml-auto flex gap-2">
              <Button size="sm" variant="plate" onClick={randomise}>
                🎲 {t('placement.auto')}
              </Button>
              <Button size="sm" variant="ghost" onClick={clear}>
                {t('placement.clear')}
              </Button>
            </div>
          </div>

          {error && (
            <motion.p
              key={error}
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-2 text-xs text-damage"
              role="status"
            >
              {/* Engine keys are `placement.x`; their German texts live under
                  `placementError.x` so they can be phrased as full sentences. */}
              {t(error.replace(/^placement\./, 'placementError.'))}
            </motion.p>
          )}
        </div>

        <aside className="flex flex-col gap-3">
          <div className="panel p-3">
            <h2 className="readout mb-2">{t('placement.fleet')}</h2>
            <div className="flex flex-col gap-1">
              {slots.map((slot) => {
                const id = makeShipId(0, slot.shipClass, slot.index);
                const isPlaced = placedIds.has(id);
                const isNext = nextSlot && makeShipId(0, nextSlot.shipClass, nextSlot.index) === id;
                return (
                  <div
                    key={id}
                    className={cn(
                      'flex items-center gap-2 rounded-md border px-2 py-1.5 transition-colors',
                      isNext
                        ? 'border-sonar bg-sonar/10'
                        : isPlaced
                          ? 'border-grid/60 bg-hull-raised/40 text-ink-faint'
                          : 'border-grid/60',
                    )}
                  >
                    <span className="flex-1 truncate text-xs">
                      {t(`ship.${slot.shipClass}`)}
                    </span>
                    <span className="flex gap-[2px]">
                      {Array.from({ length: slot.size }, (_, i) => (
                        <span
                          key={i}
                          className={cn(
                            'h-2 w-2 rounded-[1px]',
                            isPlaced ? 'bg-friendly/60' : 'bg-plate',
                          )}
                        />
                      ))}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="panel space-y-2 p-3">
            <div className="flex items-baseline justify-between">
              <span className="readout">{t('placement.stepMines')}</span>
              <span className="font-mono text-sm text-warn">
                {mines.length}/{maxMines}
              </span>
            </div>
            <p className="text-[0.65rem] leading-snug text-ink-dim">
              {t('placement.minesHint')}
            </p>
            <div className="flex items-baseline justify-between pt-1">
              <span className="readout">{t('placement.stepDecoys')}</span>
              <span className="font-mono text-sm text-ghost">
                {decoys.length}/{maxDecoys}
              </span>
            </div>
            <p className="text-[0.65rem] leading-snug text-ink-dim">
              {t('placement.decoysHint')}
            </p>
          </div>

          <Button
            variant="primary"
            size="lg"
            disabled={!complete}
            onClick={() => submitFleet(ships, mines, decoys)}
          >
            {t('placement.confirm')}
          </Button>
        </aside>
      </div>
    </div>
  );
}

function StepIndicator({ step }: { step: Step }) {
  const steps: { id: Step; label: string }[] = [
    { id: 'ships', label: t('placement.stepShips') },
    { id: 'mines', label: t('placement.stepMines') },
    { id: 'decoys', label: t('placement.stepDecoys') },
  ];
  const activeIndex = steps.findIndex((s) => s.id === step);

  return (
    <div className="flex gap-2">
      {steps.map((s, i) => (
        <div
          key={s.id}
          className={cn(
            'flex flex-1 items-center gap-2 rounded-lg border px-3 py-1.5',
            i === activeIndex
              ? 'border-sonar bg-sonar/10 text-sonar'
              : i < activeIndex
                ? 'border-friendly/40 text-friendly'
                : 'border-grid/60 text-ink-faint',
          )}
        >
          <span className="font-mono text-xs">{i < activeIndex ? '✓' : i + 1}</span>
          <span className="truncate text-xs uppercase tracking-wider">{s.label}</span>
        </div>
      ))}
    </div>
  );
}
