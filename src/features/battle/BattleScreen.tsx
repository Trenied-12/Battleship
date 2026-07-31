/**
 * The battle view.
 *
 * Holds no rules: every question it asks ("can I use this?", "what would this
 * hit?") is answered by the engine or the ability registry. Its job is layout,
 * targeting preview and getting out of the player's way.
 */

import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  areaCells,
  clampArea,
  lineFrom,
  squareAround,
  toX,
  toY,
  ARTILLERY_LENGTH,
  ARTILLERY_LENGTH_HEAVY,
  RADAR_RADIUS,
  RADAR_RADIUS_WITH_CRUISER,
  RECON_AREA_SIZE,
  type CellIndex,
  type PlayerView,
} from '@/game/engine';
import { ABILITIES } from '@/game/content/abilities';
import { torpedoPath } from '@/game/content/abilities/attack';
import { t } from '@/i18n/de';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/Button';
import { useMatchStore } from '@/stores/matchStore';
import { useMatchView } from '@/stores/useMatchView';
import { useUiStore } from '@/stores/uiStore';
import { Board, type CellVisual } from './Board';
import { EffectLayer } from './EffectLayer';
import { AbilityBar } from './AbilityBar';
import { OnlineStatus } from './OnlineStatus';
import {
  BattleLog,
  EnemyFleetStatus,
  EnergyGauge,
  FleetStatus,
  WeatherPanel,
} from './panels';

// ─────────────────────────────────────────────────────────────────────────────
// Board state derivation
// ─────────────────────────────────────────────────────────────────────────────

/** Your own waters: your fleet plus the splashes the enemy has left behind. */
function ownCells(view: PlayerView): Record<CellIndex, CellVisual> {
  const cells: Record<CellIndex, CellVisual> = {};

  for (const [cell, mark] of Object.entries(view.opponent.shotsAtMe)) {
    if (mark === 'miss') cells[Number(cell)] = 'miss';
  }
  for (const cell of view.me.decoys) cells[cell] = 'decoy';
  for (const cell of view.me.mines) cells[cell] = 'mine';

  for (const ship of view.me.ships) {
    const submerged = ship.submergedUntil !== null && view.round < ship.submergedUntil;
    for (const cell of ship.cells) {
      cells[cell] = ship.sunk
        ? 'shipSunk'
        : ship.hits.includes(cell)
          ? 'shipHit'
          : submerged
            ? 'submerged'
            : 'ship';
    }
  }
  return cells;
}

/** Enemy waters: strictly what you have learned, nothing more. */
function enemyCells(view: PlayerView): Record<CellIndex, CellVisual> {
  const cells: Record<CellIndex, CellVisual> = {};
  for (const [cell, mark] of Object.entries(view.me.intel.marks)) {
    cells[Number(cell)] = mark as CellVisual;
  }
  return cells;
}

/** Which cells the pending action would affect, for the aiming preview. */
function previewCells(
  view: PlayerView,
  ability: string | null,
  hover: CellIndex | null,
  orientation: 'h' | 'v',
): CellIndex[] {
  if (hover === null) return [];
  if (!ability) return [hover];

  switch (ability) {
    case 'radar': {
      const hasCruiser = view.me.ships.some(
        (s) => s.shipClass === 'cruiser' && !s.sunk,
      );
      return squareAround(
        hover,
        hasCruiser ? RADAR_RADIUS_WITH_CRUISER : RADAR_RADIUS,
      );
    }
    case 'artillery':
      return lineFrom(
        hover,
        view.me.gadgets.includes('heavyOrdnance')
          ? ARTILLERY_LENGTH_HEAVY
          : ARTILLERY_LENGTH,
        orientation,
      );
    case 'torpedo':
      return torpedoPath(hover, orientation);
    case 'recon':
      return areaCells(
        clampArea(toX(hover), toY(hover), RECON_AREA_SIZE, RECON_AREA_SIZE),
      );
    default:
      return [hover];
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Screen
// ─────────────────────────────────────────────────────────────────────────────

export function BattleScreen({ onExit }: { onExit: () => void }) {
  const view = useMatchView();
  const overlays = useMatchStore((s) => s.overlays);
  const selected = useMatchStore((s) => s.selectedAbility);
  const pendingTargets = useMatchStore((s) => s.pendingTargets);
  const orientation = useMatchStore((s) => s.orientation);
  const setOrientation = useMatchStore((s) => s.setOrientation);
  const hoverCell = useMatchStore((s) => s.hoverCell);
  const setHover = useMatchStore((s) => s.setHover);
  const targetCell = useMatchStore((s) => s.targetCell);
  // Not named `useOnShip`: a `use…` prefix makes lint rules treat a plain store
  // method as a React Hook and flag every call site.
  const applyShipAbility = useMatchStore((s) => s.useAbilityOnOwnShip);
  const aiThinking = useMatchStore((s) => s.aiThinking);
  const error = useMatchStore((s) => s.error);
  const clearError = useMatchStore((s) => s.clearError);
  const resign = useMatchStore((s) => s.resign);

  const focusedBoard = useUiStore((s) => s.focusedBoard);
  const setFocusedBoard = useUiStore((s) => s.setFocusedBoard);
  const [confirmResign, setConfirmResign] = useState(false);

  // R rotates line-targeted abilities — the same key as during placement.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key.toLowerCase() === 'r') {
        setOrientation(orientation === 'h' ? 'v' : 'h');
      }
      if (event.key === 'Escape') useMatchStore.getState().selectAbility(null);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [orientation, setOrientation]);

  // Errors are transient nudges, not modal blockers.
  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(clearError, 2600);
    return () => clearTimeout(timer);
  }, [error, clearError]);

  const own = useMemo(() => (view ? ownCells(view) : {}), [view]);
  const enemy = useMemo(() => (view ? enemyCells(view) : {}), [view]);
  const preview = useMemo(
    () => (view ? previewCells(view, selected, hoverCell, orientation) : []),
    [view, selected, hoverCell, orientation],
  );

  if (!view) return null;

  const myTurn = view.isMyTurn && !aiThinking;
  const shotCells = new Set(Object.keys(view.me.intel.marks).map(Number));
  const needsOwnShip =
    selected !== null && ABILITIES[selected].targeting === 'ownShip';
  const multiRemaining =
    selected && ABILITIES[selected].targeting === 'multi'
      ? (ABILITIES[selected].targetCount ?? 1) - pendingTargets.length
      : 0;

  return (
    <div className="mx-auto flex min-h-full w-full max-w-7xl flex-col gap-3 p-3 lg:p-5">
      {/* ── Status bar ─────────────────────────────────────────────── */}
      <header className="panel flex flex-wrap items-center gap-3 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <motion.span
            animate={{ opacity: myTurn ? [1, 0.4, 1] : 1 }}
            transition={{ duration: 1.6, repeat: myTurn ? Infinity : 0 }}
            className={cn(
              'h-2.5 w-2.5 rounded-full',
              myTurn ? 'bg-friendly' : 'bg-warn',
            )}
          />
          <span className="text-sm font-semibold uppercase tracking-wider">
            {myTurn ? t('battle.yourTurn') : aiThinking ? t('battle.thinking') : t('battle.enemyTurn')}
          </span>
        </div>

        <span className="font-mono text-xs text-ink-faint">
          {t('battle.round')} {view.round} · {t('battle.turn')} {view.turn}
        </span>

        <OnlineStatus />

        <div className="ml-auto flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => setConfirmResign(true)}>
            {t('battle.resign')}
          </Button>
        </div>
      </header>

      <div className="grid flex-1 gap-3 lg:grid-cols-[1fr_15rem]">
        {/* ── Boards ───────────────────────────────────────────────── */}
        <div className="flex flex-col gap-3">
          {/* Mobile board switcher — two 10×10 grids never fit side by side. */}
          <div className="flex gap-1 lg:hidden">
            {(['enemy', 'own'] as const).map((board) => (
              <button
                key={board}
                type="button"
                onClick={() => setFocusedBoard(board)}
                className={cn(
                  'flex-1 rounded-lg border px-3 py-1.5 text-xs uppercase tracking-wider',
                  focusedBoard === board
                    ? 'border-sonar bg-sonar/15 text-sonar'
                    : 'border-grid text-ink-dim',
                )}
              >
                {board === 'enemy' ? t('battle.enemyWaters') : t('battle.yourWaters')}
              </button>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* Enemy board — where you act */}
            <div className={cn(focusedBoard === 'enemy' ? 'block' : 'hidden', 'lg:block')}>
              <BoardHeading
                title={t('battle.enemyWaters')}
                subtitle={
                  multiRemaining > 0
                    ? t('battle.selectTargets', { n: multiRemaining })
                    : selected
                      ? t(`ability.${selected}`)
                      : t('ability.shot')
                }
                accent
              />
              <Board
                label={t('battle.enemyWaters')}
                cells={enemy}
                preview={myTurn && !needsOwnShip ? preview : []}
                selected={pendingTargets}
                smoke={view.opponent.visibleSmoke}
                interactive={myTurn && !needsOwnShip}
                disabledCells={selected === null ? shotCells : undefined}
                onCellClick={targetCell}
                onCellHover={setHover}
              >
                <EffectLayer overlays={overlays.filter((o) => o.board === 'enemy')} />
              </Board>
            </div>

            {/* Own board — where you are acted upon */}
            <div className={cn(focusedBoard === 'own' ? 'block' : 'hidden', 'lg:block')}>
              <BoardHeading title={t('battle.yourWaters')} subtitle={view.me.displayName} />
              <Board label={t('battle.yourWaters')} cells={own}>
                <EffectLayer overlays={overlays.filter((o) => o.board === 'own')} />
              </Board>
            </div>
          </div>

          {/* ── Controls ────────────────────────────────────────────── */}
          <div className="panel flex flex-col gap-3 p-3">
            <AbilityBar />

            {selected && ABILITIES[selected].targeting === 'line' && (
              <div className="flex items-center gap-2">
                <span className="readout">Ausrichtung</span>
                {(['h', 'v'] as const).map((o) => (
                  <Button
                    key={o}
                    size="sm"
                    variant={orientation === o ? 'primary' : 'plate'}
                    onClick={() => setOrientation(o)}
                  >
                    {o === 'h' ? '↔ Waagerecht' : '↕ Senkrecht'}
                  </Button>
                ))}
                <span className="text-[0.65rem] text-ink-faint">Taste R</span>
              </div>
            )}

            {needsOwnShip && (
              <OwnShipPicker view={view} onPick={(id) => applyShipAbility(selected, id)} />
            )}
          </div>
        </div>

        {/* ── Side console ─────────────────────────────────────────── */}
        <aside className="flex flex-col gap-3">
          <div className="panel p-3">
            <EnergyGauge energy={view.me.energy} />
          </div>
          <WeatherPanel view={view} />
          <EnemyFleetStatus view={view} />
          <FleetStatus player={view.me} revealed title={t('battle.fleetStatus')} />
          <BattleLog view={view} />
        </aside>
      </div>

      {/* ── Transient error toast ──────────────────────────────────── */}
      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="pointer-events-none fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-damage/60 bg-hull px-4 py-2 text-sm text-damage shadow-lg"
            role="status"
          >
            {t(error)}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Resign confirmation ────────────────────────────────────── */}
      <AnimatePresence>
        {confirmResign && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-abyss/80 p-4"
          >
            <motion.div
              initial={{ scale: 0.92, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              className="panel-raised w-full max-w-sm p-5"
            >
              <p className="mb-4 text-sm">{t('battle.resignConfirm')}</p>
              <div className="flex gap-2">
                <Button
                  variant="danger"
                  className="flex-1"
                  onClick={() => {
                    setConfirmResign(false);
                    resign();
                    onExit();
                  }}
                >
                  {t('battle.resign')}
                </Button>
                <Button variant="ghost" className="flex-1" onClick={() => setConfirmResign(false)}>
                  {t('common.cancel')}
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function BoardHeading({
  title,
  subtitle,
  accent,
}: {
  title: string;
  subtitle?: string;
  accent?: boolean;
}) {
  return (
    <div className="mb-1.5 flex items-baseline justify-between gap-2">
      <h2
        className={cn(
          'text-xs font-semibold uppercase tracking-[0.16em]',
          accent ? 'text-sonar' : 'text-ink-dim',
        )}
      >
        {title}
      </h2>
      {subtitle && <span className="truncate text-[0.65rem] text-ink-faint">{subtitle}</span>}
    </div>
  );
}

/** Dive, smoke and repair aim at one of YOUR ships, not at a cell. */
function OwnShipPicker({
  view,
  onPick,
}: {
  view: PlayerView;
  onPick: (shipId: string) => void;
}) {
  const candidates = view.me.ships.filter((s) => !s.sunk);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="readout">Schiff wählen</span>
      {candidates.map((ship) => (
        <Button key={ship.id} size="sm" variant="plate" onClick={() => onPick(ship.id)}>
          {t(`ship.${ship.shipClass}`)}
          {ship.hits.length > 0 && <span className="text-fire">·{ship.hits.length}</span>}
        </Button>
      ))}
    </div>
  );
}
