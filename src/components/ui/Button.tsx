import { motion } from 'framer-motion';
import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import { cn } from '@/lib/cn';

type Variant = 'primary' | 'ghost' | 'danger' | 'plate';
type Size = 'sm' | 'md' | 'lg';

const VARIANTS: Record<Variant, string> = {
  primary:
    'bg-sonar/15 text-sonar border-sonar/50 hover:bg-sonar/25 hover:border-sonar ' +
    'shadow-[0_0_24px_-8px_var(--color-sonar)]',
  plate:
    'bg-hull-raised/80 text-ink border-grid hover:border-sonar/60 hover:text-sonar',
  ghost: 'bg-transparent text-ink-dim border-transparent hover:text-ink hover:bg-hull/60',
  danger: 'bg-damage/10 text-damage border-damage/40 hover:bg-damage/20 hover:border-damage',
};

const SIZES: Record<Size, string> = {
  sm: 'px-3 py-1.5 text-xs',
  md: 'px-4 py-2.5 text-sm',
  lg: 'px-6 py-3.5 text-base',
};

export interface ButtonProps extends ComponentPropsWithoutRef<'button'> {
  variant?: Variant;
  size?: Size;
  icon?: ReactNode;
}

export function Button({
  variant = 'plate',
  size = 'md',
  icon,
  className,
  children,
  disabled,
  ...props
}: ButtonProps) {
  return (
    <motion.button
      whileTap={disabled ? undefined : { scale: 0.97 }}
      // A slightly slower spring than the default reads as "heavy machinery"
      // rather than "web app", which is the whole tone of the interface.
      transition={{ type: 'spring', stiffness: 500, damping: 30 }}
      disabled={disabled}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-lg border font-medium',
        'uppercase tracking-wider transition-colors duration-150',
        'disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-current',
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...(props as ComponentPropsWithoutRef<typeof motion.button>)}
    >
      {icon}
      {children}
    </motion.button>
  );
}
