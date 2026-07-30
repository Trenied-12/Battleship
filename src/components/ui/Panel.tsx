import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export function Panel({
  title,
  action,
  className,
  bodyClassName,
  children,
}: {
  title?: ReactNode;
  action?: ReactNode;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
}) {
  return (
    <section className={cn('panel flex flex-col overflow-hidden', className)}>
      {(title || action) && (
        <header className="flex items-center justify-between gap-2 border-b border-grid/60 px-3 py-2">
          <h2 className="readout">{title}</h2>
          {action}
        </header>
      )}
      <div className={cn('p-3', bodyClassName)}>{children}</div>
    </section>
  );
}

/** Labelled numeric readout — the console's basic unit of information. */
export function Readout({
  label,
  value,
  accent,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  accent?: string;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col gap-0.5', className)}>
      <span className="readout">{label}</span>
      <span className={cn('stat-value', accent)}>{value}</span>
    </div>
  );
}
