/**
 * Board geometry helpers.
 *
 * Cells are flat indices 0..99 (ADR-007). Everything that needs to reason about
 * neighbourhoods, lines or rectangles goes through this module so the
 * off-by-one and row-wrap bugs live in exactly one place.
 */

import { BOARD_SIZE, CELL_COUNT } from './constants';
import type { Area, CellIndex, Orientation } from './types';

export const toX = (cell: CellIndex): number => cell % BOARD_SIZE;
export const toY = (cell: CellIndex): number => Math.floor(cell / BOARD_SIZE);
export const toCell = (x: number, y: number): CellIndex => y * BOARD_SIZE + x;

export const isOnBoard = (cell: CellIndex): boolean =>
  Number.isInteger(cell) && cell >= 0 && cell < CELL_COUNT;

export const isValidXY = (x: number, y: number): boolean =>
  x >= 0 && x < BOARD_SIZE && y >= 0 && y < BOARD_SIZE;

/** Column letters A..J, rows 1..10 — `toLabel(47) === 'H5'`. */
export function toLabel(cell: CellIndex): string {
  return `${String.fromCharCode(65 + toX(cell))}${toY(cell) + 1}`;
}

export function fromLabel(label: string): CellIndex | null {
  const match = /^([A-Ja-j])(10|[1-9])$/.exec(label.trim());
  if (!match) return null;
  const x = match[1].toUpperCase().charCodeAt(0) - 65;
  const y = Number(match[2]) - 1;
  return toCell(x, y);
}

export const ALL_CELLS: readonly CellIndex[] = Array.from(
  { length: CELL_COUNT },
  (_, i) => i,
);

/** The cells a ship of `size` would occupy. Empty if it would leave the board. */
export function shipCells(
  origin: CellIndex,
  size: number,
  orientation: Orientation,
): CellIndex[] {
  const x = toX(origin);
  const y = toY(origin);
  if (orientation === 'h' && x + size > BOARD_SIZE) return [];
  if (orientation === 'v' && y + size > BOARD_SIZE) return [];

  const cells: CellIndex[] = [];
  for (let i = 0; i < size; i++) {
    cells.push(orientation === 'h' ? toCell(x + i, y) : toCell(x, y + i));
  }
  return cells;
}

/** The 4 orthogonal neighbours. */
export function orthogonalNeighbours(cell: CellIndex): CellIndex[] {
  const x = toX(cell);
  const y = toY(cell);
  const out: CellIndex[] = [];
  if (x > 0) out.push(toCell(x - 1, y));
  if (x < BOARD_SIZE - 1) out.push(toCell(x + 1, y));
  if (y > 0) out.push(toCell(x, y - 1));
  if (y < BOARD_SIZE - 1) out.push(toCell(x, y + 1));
  return out;
}

/** The up-to-8 surrounding cells — used for the no-touching placement rule. */
export function surroundingCells(cell: CellIndex): CellIndex[] {
  const x = toX(cell);
  const y = toY(cell);
  const out: CellIndex[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (isValidXY(nx, ny)) out.push(toCell(nx, ny));
    }
  }
  return out;
}

/** A square block clipped to the board — radar footprint. */
export function squareAround(center: CellIndex, radius: number): CellIndex[] {
  const cx = toX(center);
  const cy = toY(center);
  const out: CellIndex[] = [];
  for (let y = cy - radius; y <= cy + radius; y++) {
    for (let x = cx - radius; x <= cx + radius; x++) {
      if (isValidXY(x, y)) out.push(toCell(x, y));
    }
  }
  return out;
}

/** `length` cells starting at `origin`, clipped at the board edge. */
export function lineFrom(
  origin: CellIndex,
  length: number,
  orientation: Orientation,
): CellIndex[] {
  const x = toX(origin);
  const y = toY(origin);
  const out: CellIndex[] = [];
  for (let i = 0; i < length; i++) {
    const nx = orientation === 'h' ? x + i : x;
    const ny = orientation === 'v' ? y + i : y;
    if (!isValidXY(nx, ny)) break;
    out.push(toCell(nx, ny));
  }
  return out;
}

/** The full row or column through a cell — the torpedo's travel path. */
export function fullLine(cell: CellIndex, orientation: Orientation): CellIndex[] {
  const out: CellIndex[] = [];
  for (let i = 0; i < BOARD_SIZE; i++) {
    out.push(orientation === 'h' ? toCell(i, toY(cell)) : toCell(toX(cell), i));
  }
  return out;
}

export function areaCells(area: Area): CellIndex[] {
  const out: CellIndex[] = [];
  for (let y = area.y; y < area.y + area.h; y++) {
    for (let x = area.x; x < area.x + area.w; x++) {
      if (isValidXY(x, y)) out.push(toCell(x, y));
    }
  }
  return out;
}

/** Clamps a w×h rectangle so it stays fully on the board. */
export function clampArea(x: number, y: number, w: number, h: number): Area {
  return {
    x: Math.max(0, Math.min(x, BOARD_SIZE - w)),
    y: Math.max(0, Math.min(y, BOARD_SIZE - h)),
    w,
    h,
  };
}

/** Human-readable span, e.g. `A2 – D5`, for recon reports. */
export function areaLabel(area: Area): string {
  const from = toCell(area.x, area.y);
  const to = toCell(area.x + area.w - 1, area.y + area.h - 1);
  return `${toLabel(from)} – ${toLabel(to)}`;
}
