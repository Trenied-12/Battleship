/**
 * Ability hotbar.
 *
 * Renders whatever the registry contains — it never hardcodes a list, so a new
 * Season ability appears here the moment it is registered (ADR-006). Buttons
 * are disabled through the SAME `checkAbility` call the engine uses to validate
 * the action, so a greyed-out button and a rejected move can never disagree.
 */

import { motion } from 'framer-motion';
import { availableAbilityIds, ABILITIES } from '@/game/content/abilities';
import type { AbilityId } from '@/game/engine';
import { t } from '@/i18n/de';
import { cn } from '@/lib/cn';
import { useMatchStore } from '@/stores/matchStore';
import { useMatchView } from '@/stores/useMatchView';

export function AbilityBar() {
  const view = useMatchView();
  const selected = useMatchStore((s) => s.selectedAbility);
  const selectAbility = useMatchStore((s) => s.selectAbility);
  const canUse = useMatchStore((s) => s.canUse);
  const abilityCost = useMatchStore((s) => s.abilityCost);

  if (!view) return null;

  const ids = availableAbilityIds(view.me.gadgets);
  const myTurn = view.isMyTurn;

  return (
    <div className="flex flex-wrap gap-1.5">
      <AbilityButton
        id="shot"
        label={t('ability.shot')}
        icon="🎯"
        cost={0}
        active={selected === null}
        disabled={!myTurn}
        reason={undefined}
        onClick={() => selectAbility(null)}
      />

      {ids.map((id) => {
        const availability = canUse(id);
        return (
          <AbilityButton
            key={id}
            id={id}
            label={t(`ability.${id}`)}
            icon={ABILITIES[id].icon}
            cost={abilityCost(id)}
            active={selected === id}
            disabled={!myTurn || !availability.ok}
            reason={availability.reason}
            onClick={() => selectAbility(id)}
          />
        );
      })}
    </div>
  );
}

function AbilityButton({
  id,
  label,
  icon,
  cost,
  active,
  disabled,
  reason,
  onClick,
}: {
  id: AbilityId;
  label: string;
  icon: string;
  cost: number;
  active: boolean;
  disabled: boolean;
  reason?: string;
  onClick: () => void;
}) {
  // The tooltip explains WHY something is unavailable — "not enough energy" is
  // far more useful than a button that simply refuses to respond.
  const title = `${label} — ${t(`ability.${id}Desc`)}${reason ? `\n\n⚠ ${t(reason)}` : ''}`;

  return (
    <motion.button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      whileTap={disabled ? undefined : { scale: 0.95 }}
      className={cn(
        'group relative flex min-w-[4.25rem] flex-col items-center gap-0.5 rounded-lg border px-2 py-1.5',
        'transition-colors duration-150',
        active
          ? 'border-sonar bg-sonar/20 text-sonar shadow-[0_0_20px_-6px_var(--color-sonar)]'
          : 'border-grid bg-hull-raised/70 text-ink-dim hover:border-sonar/50 hover:text-ink',
        disabled && 'cursor-not-allowed opacity-35 hover:border-grid hover:text-ink-dim',
      )}
    >
      <span className="text-base leading-none" aria-hidden>
        {icon}
      </span>
      <span className="max-w-[5rem] truncate text-[0.6rem] uppercase tracking-wide">
        {label}
      </span>
      <span
        className={cn(
          'font-mono text-[0.6rem] tabular-nums',
          cost === 0 ? 'text-friendly' : 'text-warn',
        )}
      >
        {cost === 0 ? t('ability.free') : `⚡${cost}`}
      </span>
    </motion.button>
  );
}
