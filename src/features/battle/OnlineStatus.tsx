/**
 * Online status strip.
 *
 * Answers the two questions a player asks the moment nothing happens for a few
 * seconds: is the other side still there, and how long have they had the turn?
 * Without it, a thinking opponent and a disconnected one look identical, and
 * the natural conclusion is that the game is broken.
 *
 * Renders nothing at all in an offline match.
 */

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { t } from '@/i18n/de';
import { cn } from '@/lib/cn';
import { useMatchStore } from '@/stores/matchStore';
import { useOnlineStore } from '@/stores/onlineStore';

/** A heartbeat beats every 20s; three missed in a row is not a hiccup. */
const PRESENCE_TIMEOUT_MS = 65_000;
/** How long a turn may take before the wait is called out. */
const TURN_SOFT_LIMIT_S = 90;

export function OnlineStatus() {
  const mode = useMatchStore((s) => s.mode);
  const awaitingRemote = useMatchStore((s) => s.awaitingRemote);
  const turn = useMatchStore((s) => s.state?.turn ?? 0);
  const activePlayer = useMatchStore((s) => s.state?.activePlayer);
  const viewer = useMatchStore((s) => s.viewer);

  const opponentName = useOnlineStore((s) => s.opponentName);
  const opponentSeenAt = useOnlineStore((s) => s.opponentSeenAt);

  const [elapsed, setElapsed] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  // One timer for both readings. Restarting it on every turn is what makes the
  // clock measure *this* turn rather than the whole match.
  useEffect(() => {
    setElapsed(0);
    const id = setInterval(() => {
      setElapsed((value) => value + 1);
      setNow(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, [turn]);

  if (mode !== 'online') return null;

  const present = opponentSeenAt !== null && now - opponentSeenAt < PRESENCE_TIMEOUT_MS;
  const theirTurn = activePlayer !== viewer;
  const overdue = theirTurn && elapsed > TURN_SOFT_LIMIT_S;

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.7rem]">
      <span className="flex items-center gap-1.5">
        <motion.span
          animate={{ opacity: present ? [1, 0.35, 1] : 1 }}
          transition={{ duration: 2.4, repeat: present ? Infinity : 0 }}
          className={cn('h-2 w-2 rounded-full', present ? 'bg-friendly' : 'bg-damage')}
        />
        <span className={present ? 'text-ink-dim' : 'text-damage'}>
          {present ? t('online.opponentOnline') : t('online.opponentAway')}
        </span>
      </span>

      {opponentName && <span className="text-ink-faint">{opponentName}</span>}

      {/* Only worth showing while somebody is actually being waited on. */}
      {(theirTurn || awaitingRemote) && (
        <span
          className={cn(
            'font-mono tabular-nums',
            overdue ? 'text-warn' : 'text-ink-faint',
          )}
        >
          {awaitingRemote ? t('online.resolving') : t('online.waitingForOpponent')} {formatClock(elapsed)}
        </span>
      )}

      {overdue && !present && (
        <span className="text-[0.65rem] text-warn">{t('online.opponentGoneHint')}</span>
      )}
    </div>
  );
}

function formatClock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
