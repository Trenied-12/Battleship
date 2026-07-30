/**
 * Turns the engine's effect stream into animation.
 *
 * This component contains no game rules whatsoever — it is a renderer for a
 * script the engine already wrote (ARCHITECTURE §3). That is why the exact same
 * layer will drive replays in Phase 5 without a single change: a replay simply
 * feeds it the same effects again.
 */

import { AnimatePresence, motion } from 'framer-motion';
import { BOARD_SIZE, toX, toY, type CellIndex } from '@/game/engine';
import { useUiStore } from '@/stores/uiStore';
import type { Overlay } from '@/stores/matchStore';

/** Percentage rect for a cell, so the layer scales with the board. */
function rect(cell: CellIndex) {
  const unit = 100 / BOARD_SIZE;
  return {
    left: `${toX(cell) * unit}%`,
    top: `${toY(cell) * unit}%`,
    width: `${unit}%`,
    height: `${unit}%`,
  };
}

function bounds(cells: CellIndex[]) {
  const xs = cells.map(toX);
  const ys = cells.map(toY);
  const unit = 100 / BOARD_SIZE;
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return {
    left: `${minX * unit}%`,
    top: `${minY * unit}%`,
    width: `${(Math.max(...xs) - minX + 1) * unit}%`,
    height: `${(Math.max(...ys) - minY + 1) * unit}%`,
  };
}

export function EffectLayer({ overlays }: { overlays: Overlay[] }) {
  const motionOn = useUiStore((s) => s.motion);
  // With motion disabled the information must still arrive — effects render as
  // static markers that fade, rather than not rendering at all.
  const duration = motionOn ? 1 : 0.01;

  return (
    <AnimatePresence>
      {overlays.map(({ id, effect }) => {
        switch (effect.kind) {
          case 'shot': {
            const isHit = effect.result === 'hit' || effect.result === 'sunk';
            const isEvaded = effect.result === 'evaded';
            return (
              <motion.div
                key={id}
                style={rect(effect.cell)}
                className="absolute flex items-center justify-center"
                initial={{ scale: 0.2, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 1.4, opacity: 0 }}
                transition={{ duration: 0.28 * duration, ease: 'easeOut' }}
              >
                <span
                  className={
                    isHit
                      ? 'absolute inset-0 rounded-full bg-fire/70 blur-[6px]'
                      : isEvaded
                        ? 'absolute inset-0 rounded-full bg-sonar/40 blur-[4px]'
                        : 'absolute inset-1 rounded-full border-2 border-sonar/70'
                  }
                />
                {isHit && (
                  <motion.span
                    className="absolute inset-0 rounded-full border-2 border-fire"
                    initial={{ scale: 0.4, opacity: 1 }}
                    animate={{ scale: 2.4, opacity: 0 }}
                    transition={{ duration: 0.7 * duration, ease: 'easeOut' }}
                  />
                )}
              </motion.div>
            );
          }

          case 'mine':
            return (
              <motion.div
                key={id}
                style={rect(effect.cell)}
                className="absolute flex items-center justify-center"
                initial={{ scale: 0.3, opacity: 0 }}
                animate={{ scale: [0.3, 1.5, 1], opacity: [0, 1, 0.9] }}
                exit={{ opacity: 0, scale: 2 }}
                transition={{ duration: 0.6 * duration }}
              >
                <span className="absolute inset-[-40%] rounded-full bg-warn/50 blur-md" />
                <span className="relative text-lg">💥</span>
              </motion.div>
            );

          case 'shipSunk':
            return (
              <motion.div
                key={id}
                style={bounds(effect.cells)}
                className="absolute flex items-center justify-center overflow-hidden rounded-sm"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.4 * duration }}
              >
                {/* The hull slides under the surface as it goes down. */}
                <motion.span
                  className="absolute inset-0 rounded-sm bg-damage/60"
                  initial={{ y: '0%' }}
                  animate={{ y: '110%' }}
                  transition={{ duration: 1.3 * duration, ease: 'easeIn' }}
                />
                <motion.span
                  className="relative text-xs font-bold tracking-widest text-damage"
                  initial={{ opacity: 0, scale: 0.7 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: 0.25 * duration }}
                >
                  VERSENKT
                </motion.span>
              </motion.div>
            );

          case 'radar':
            return (
              <motion.div
                key={id}
                style={bounds(effect.cells)}
                className="absolute flex items-center justify-center rounded-md border-2 border-sonar/80"
                initial={{ opacity: 0, scale: 0.7 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.35 * duration }}
              >
                <span className="absolute inset-0 rounded-md bg-sonar/15" />
                <motion.span
                  className="absolute inset-0 origin-center"
                  animate={motionOn ? { rotate: 360 } : undefined}
                  transition={{ duration: 1.8, ease: 'linear', repeat: Infinity }}
                >
                  <span className="absolute left-1/2 top-1/2 h-1/2 w-px origin-top bg-gradient-to-b from-sonar-glow to-transparent" />
                </motion.span>
                <span className="relative rounded bg-abyss/85 px-2 py-1 font-mono text-sm font-bold text-sonar-glow">
                  {effect.count}
                  {effect.unreliable && <span className="text-warn">?</span>}
                </span>
              </motion.div>
            );

          case 'radarBlocked':
            return (
              <motion.div
                key={id}
                style={bounds(effect.cells)}
                className="absolute flex items-center justify-center rounded-md border-2 border-dashed border-ink-faint bg-ink/20"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
              >
                <span className="rounded bg-abyss/85 px-2 py-1 font-mono text-[0.6rem] uppercase tracking-widest text-ink-dim">
                  Geblockt
                </span>
              </motion.div>
            );

          case 'recon': {
            const unit = 100 / BOARD_SIZE;
            return (
              <motion.div
                key={id}
                style={{
                  left: `${effect.area.x * unit}%`,
                  top: `${effect.area.y * unit}%`,
                  width: `${effect.area.w * unit}%`,
                  height: `${effect.area.h * unit}%`,
                }}
                className={`absolute flex items-center justify-center rounded-md border-2 ${
                  effect.present ? 'border-warn bg-warn/15' : 'border-friendly bg-friendly/10'
                }`}
                initial={{ opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.35 * duration }}
              >
                <span className="rounded bg-abyss/85 px-2 py-1 font-mono text-[0.65rem] uppercase tracking-wider">
                  {effect.present ? '⚠ Kontakt' : '✓ Frei'}
                </span>
              </motion.div>
            );
          }

          case 'torpedoRun': {
            const path = effect.path;
            if (path.length === 0) return null;
            const from = rect(path[0]);
            const to = rect(path[path.length - 1]);
            return (
              <motion.div
                key={id}
                className="absolute flex items-center justify-center text-base"
                style={{ ...from }}
                initial={{ left: from.left, top: from.top, opacity: 0 }}
                animate={{ left: to.left, top: to.top, opacity: 1 }}
                exit={{ opacity: 0, scale: 1.6 }}
                transition={{ duration: 0.75 * duration, ease: 'easeIn' }}
              >
                <span className="absolute inset-0 rounded-full bg-sonar/40 blur-sm" />
                <span className="relative">🚀</span>
              </motion.div>
            );
          }

          case 'smoke':
            return (
              <motion.div
                key={id}
                style={bounds(effect.cells)}
                className="absolute rounded-lg bg-ink/40 backdrop-blur-[2px]"
                initial={{ opacity: 0, scale: 0.7 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.5 * duration }}
              />
            );

          case 'dive':
          case 'repair':
            return null; // reported in the log and the fleet panel instead

          default:
            return null;
        }
      })}
    </AnimatePresence>
  );
}
