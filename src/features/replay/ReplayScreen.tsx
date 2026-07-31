/**
 * Replay browser and player.
 *
 * The player holds no game logic whatsoever: it asks `replayTo(replay, step)`
 * for the state after N actions and renders it. Stepping backwards is the same
 * call with a smaller N, which is why scrubbing cannot drift out of sync with
 * playing — there is only one code path.
 */

import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Button } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Panel';
import { Board, type CellVisual } from '@/features/battle/Board';
import { replayTo, type Replay } from '@/game/replay';
import type { CellIndex, GameState, PlayerSlot } from '@/game/engine';
import { t } from '@/i18n/de';
import { cn } from '@/lib/cn';
import { useReplayStore } from '@/stores/replayStore';

const SPEEDS = [0.5, 1, 2, 4] as const;

export function ReplayScreen({ onBack }: { onBack: () => void }) {
  const replays = useReplayStore((s) => s.replays);
  const [openId, setOpenId] = useState<string | null>(null);

  const open = replays.find((r) => r.id === openId) ?? null;

  if (open) {
    return <ReplayPlayer replay={open} onClose={() => setOpenId(null)} />;
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-5 p-4 lg:p-6">
      <header className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black uppercase tracking-[0.15em] text-sonar text-glow">
            {t('menu.replays')}
          </h1>
          <p className="mt-0.5 text-xs text-ink-dim">{t('replay.subtitle')}</p>
        </div>
        <Button variant="ghost" size="sm" onClick={onBack}>
          {t('common.back')}
        </Button>
      </header>

      {replays.length === 0 ? (
        <Panel>
          <p className="py-8 text-center text-sm text-ink-faint">{t('replay.empty')}</p>
        </Panel>
      ) : (
        <ul className="flex flex-col gap-2">
          {replays.map((replay, index) => {
            const won = replay.winner === replay.viewer;
            return (
              <motion.li
                key={replay.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.03 }}
                className="panel flex items-center gap-3 p-3"
              >
                <span className="text-xl" aria-hidden>
                  {won ? '🏆' : '🏴'}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-ink">
                    {replay.players[0].displayName} · {replay.players[1].displayName}
                  </p>
                  <p className="font-mono text-[0.65rem] text-ink-faint">
                    {formatDate(replay.finishedAt)} · {t('replay.turns', { n: replay.turns })} ·{' '}
                    {replay.mode === 'online' ? t('replay.online') : t('replay.offline')}
                  </p>
                </div>
                <Button size="sm" onClick={() => setOpenId(replay.id)}>
                  ▶ {t('replay.watch')}
                </Button>
              </motion.li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function ReplayPlayer({ replay, onClose }: { replay: Replay; onClose: () => void }) {
  const total = replay.entries.length;
  const [step, setStep] = useState(total);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);

  // Recomputed from the start on every change — a few hundred pure reducer
  // calls, and it removes the whole class of bug where rewinding leaves stale
  // state behind.
  const frame = useMemo(() => replayTo(replay, step), [replay, step]);

  useEffect(() => {
    if (!playing) return;
    if (step >= total) {
      setPlaying(false);
      return;
    }
    const id = setTimeout(() => setStep((s) => Math.min(total, s + 1)), 900 / speed);
    return () => clearTimeout(id);
  }, [playing, step, total, speed]);

  const state = frame.state;
  const viewer = replay.viewer;
  const opponent: PlayerSlot = viewer === 0 ? 1 : 0;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col gap-3 p-3 lg:p-5">
      <header className="panel flex flex-wrap items-center gap-3 px-4 py-2.5">
        <span className="text-sm font-semibold uppercase tracking-wider text-sonar">
          {t('replay.title')}
        </span>
        <span className="font-mono text-xs text-ink-faint">
          {t('battle.round')} {state.round} · {t('battle.turn')} {state.turn} ·{' '}
          {step}/{total}
        </span>
        <Button size="sm" variant="ghost" className="ml-auto" onClick={onClose}>
          {t('common.back')}
        </Button>
      </header>

      <div className="grid gap-4 lg:grid-cols-2">
        <div>
          <h2 className="mb-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-ink-dim">
            {state.players[viewer].displayName}
          </h2>
          <Board label={t('battle.yourWaters')} cells={boardCells(state, viewer)} />
        </div>
        <div>
          <h2 className="mb-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-sonar">
            {state.players[opponent].displayName}
          </h2>
          <Board label={t('battle.enemyWaters')} cells={boardCells(state, opponent)} />
        </div>
      </div>

      {/* ── Transport controls ───────────────────────────────────────── */}
      <div className="panel flex flex-wrap items-center gap-2 p-3">
        <Button size="sm" onClick={() => setStep(0)} disabled={step === 0}>
          ⏮
        </Button>
        <Button size="sm" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>
          ◀
        </Button>
        <Button
          size="sm"
          variant="primary"
          onClick={() => setPlaying((p) => !p)}
          disabled={step >= total}
        >
          {playing ? '⏸' : '▶'}
        </Button>
        <Button
          size="sm"
          onClick={() => setStep((s) => Math.min(total, s + 1))}
          disabled={step >= total}
        >
          ▶|
        </Button>
        <Button size="sm" onClick={() => setStep(total)} disabled={step >= total}>
          ⏭
        </Button>

        <input
          type="range"
          min={0}
          max={total}
          value={step}
          onChange={(event) => {
            setPlaying(false);
            setStep(Number(event.target.value));
          }}
          className="mx-2 min-w-[8rem] flex-1 accent-[var(--color-sonar)]"
          aria-label={t('replay.scrub')}
        />

        <div className="flex items-center gap-1">
          {SPEEDS.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setSpeed(value)}
              className={cn(
                'rounded border px-2 py-1 font-mono text-[0.65rem]',
                speed === value
                  ? 'border-sonar bg-sonar/15 text-sonar'
                  : 'border-grid text-ink-dim hover:text-ink',
              )}
            >
              {value}×
            </button>
          ))}
        </div>
      </div>

      {/* ── Log up to this point ─────────────────────────────────────── */}
      <Panel title={t('battle.log')} bodyClassName="max-h-48 overflow-y-auto p-2">
        <ol className="flex flex-col-reverse gap-0.5">
          {state.log.slice(-40).map((entry, index) => (
            <li key={index} className="font-mono text-[0.7rem] text-ink-dim">
              <span className="text-ink-faint">{entry.round}.</span>{' '}
              {t(entry.key, entry.values)}
            </li>
          ))}
        </ol>
      </Panel>
    </div>
  );
}

/**
 * One side's waters: their hulls, and where the other side has been shooting.
 *
 * In an online recording the opponent's fleet is a phantom, so only the hulls
 * that actually sank have positions — which is exactly what the player saw.
 */
function boardCells(state: GameState, slot: PlayerSlot): Record<CellIndex, CellVisual> {
  const cells: Record<CellIndex, CellVisual> = {};
  const other = slot === 0 ? 1 : 0;

  for (const [cell, mark] of Object.entries(state.players[other].intel.marks)) {
    if (mark === 'miss' || mark === 'mine') cells[Number(cell)] = mark;
  }
  for (const ship of state.players[slot].ships) {
    for (const cell of ship.cells) {
      cells[cell] = ship.sunk ? 'shipSunk' : ship.hits.includes(cell) ? 'shipHit' : 'ship';
    }
  }
  return cells;
}

function formatDate(millis: number): string {
  return new Date(millis).toLocaleString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}
