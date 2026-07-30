/**
 * The 10×10 board.
 *
 * DOM grid rather than canvas (ADR-008): every cell is a real focusable button,
 * so the whole game is playable with a keyboard and legible to a screen reader
 * — both of which would be a rewrite on canvas.
 *
 * Colour never carries meaning alone. Each state also has its own glyph and
 * outline, so the board stays readable with any form of colour blindness.
 */

import { memo } from 'react';
import { motion } from 'framer-motion';
import { ALL_CELLS, BOARD_SIZE, toLabel, toX, toY } from '@/game/engine';
import { cn } from '@/lib/cn';

export type CellVisual =
  | 'water'
  | 'ship'
  | 'shipHit'
  | 'shipSunk'
  | 'miss'
  | 'hit'
  | 'sunk'
  | 'mine'
  | 'decoy'
  | 'submerged';

const COLUMNS = Array.from({ length: BOARD_SIZE }, (_, i) => String.fromCharCode(65 + i));

/** Glyph + colour per state. The glyph is what makes it colour-blind safe. */
const VISUALS: Record<CellVisual, { className: string; glyph?: string }> = {
  water: { className: 'bg-deep/60 hover:bg-sonar/10' },
  ship: { className: 'bg-slate-500/70 border-slate-300/40' },
  shipHit: { className: 'bg-fire/70 border-fire', glyph: '✳' },
  shipSunk: { className: 'bg-damage/40 border-damage/70', glyph: '✖' },
  miss: { className: 'bg-deep/80 text-sonar-dim', glyph: '·' },
  hit: { className: 'bg-fire/60 border-fire text-abyss', glyph: '✳' },
  sunk: { className: 'bg-damage/50 border-damage text-abyss', glyph: '✖' },
  mine: { className: 'bg-warn/40 border-warn text-abyss', glyph: '◈' },
  decoy: { className: 'bg-ghost/30 border-ghost/60', glyph: '◇' },
  submerged: { className: 'bg-sonar-dim/30 border-sonar/40 border-dashed', glyph: '≈' },
};

export interface BoardProps {
  /** Visual state per cell index. */
  cells: Record<number, CellVisual>;
  /** Cells the pending action would affect — drawn as an aiming preview. */
  preview?: number[];
  /** Cells already locked in for a multi-target ability. */
  selected?: number[];
  /** Enemy smoke, drawn as a haze that blocks radar. */
  smoke?: number[];
  interactive?: boolean;
  /** Marks cells that cannot be shot again. */
  disabledCells?: Set<number>;
  onCellClick?: (cell: number) => void;
  onCellHover?: (cell: number | null) => void;
  label: string;
  className?: string;
  children?: React.ReactNode;
}

function BoardComponent({
  cells,
  preview = [],
  selected = [],
  smoke = [],
  interactive = false,
  disabledCells,
  onCellClick,
  onCellHover,
  label,
  className,
  children,
}: BoardProps) {
  const previewSet = new Set(preview);
  const selectedSet = new Set(selected);
  const smokeSet = new Set(smoke);

  return (
    <div className={cn('select-none', className)}>
      {/* Column letters */}
      <div className="grid grid-cols-[1.25rem_repeat(10,1fr)] gap-[2px] pb-[2px]">
        <span />
        {COLUMNS.map((letter) => (
          <span
            key={letter}
            className="text-center font-mono text-[0.6rem] text-ink-faint"
            aria-hidden
          >
            {letter}
          </span>
        ))}
      </div>

      <div className="flex gap-[2px]">
        {/* Row numbers */}
        <div className="grid grid-rows-10 gap-[2px]">
          {Array.from({ length: BOARD_SIZE }, (_, i) => (
            <span
              key={i}
              className="flex w-[1.25rem] items-center justify-center font-mono text-[0.6rem] text-ink-faint"
              aria-hidden
            >
              {i + 1}
            </span>
          ))}
        </div>

        {/* The grid itself, with the effect overlay stacked on top */}
        <div className="relative flex-1">
          <div
            role="grid"
            aria-label={label}
            className="grid aspect-square grid-cols-10 grid-rows-10 gap-[2px] rounded-md border border-grid/70 bg-abyss/60 p-[2px]"
          >
            {ALL_CELLS.map((cell) => {
              const visual = cells[cell] ?? 'water';
              const style = VISUALS[visual];
              const isPreview = previewSet.has(cell);
              const isSelected = selectedSet.has(cell);
              const isSmoke = smokeSet.has(cell);
              const isDisabled = disabledCells?.has(cell) ?? false;

              return (
                <button
                  key={cell}
                  role="gridcell"
                  type="button"
                  disabled={!interactive || isDisabled}
                  aria-label={`${toLabel(cell)} — ${visual}`}
                  aria-rowindex={toY(cell) + 1}
                  aria-colindex={toX(cell) + 1}
                  onClick={() => onCellClick?.(cell)}
                  onMouseEnter={() => onCellHover?.(cell)}
                  onMouseLeave={() => onCellHover?.(null)}
                  onFocus={() => onCellHover?.(cell)}
                  className={cn(
                    'relative flex items-center justify-center rounded-[3px] border border-grid/40',
                    'font-mono text-[0.7rem] leading-none transition-colors duration-100',
                    style.className,
                    interactive && !isDisabled && 'cursor-crosshair',
                    !interactive && 'cursor-default',
                    isSmoke && 'after:absolute after:inset-0 after:rounded-[3px] after:bg-ink/25 after:backdrop-blur-[1px]',
                    isPreview && 'z-10 border-sonar bg-sonar/25 ring-1 ring-sonar',
                    isSelected && 'z-10 border-warn bg-warn/30 ring-1 ring-warn',
                  )}
                >
                  {style.glyph && <span aria-hidden>{style.glyph}</span>}
                  {isSelected && (
                    <motion.span
                      layoutId={`target-${cell}`}
                      className="absolute inset-0 rounded-[3px] ring-2 ring-warn"
                      aria-hidden
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Effect overlay lives above the grid so it never triggers reflow. */}
          <div className="pointer-events-none absolute inset-0">{children}</div>
        </div>
      </div>
    </div>
  );
}

export const Board = memo(BoardComponent);
