import { type LucideIcon } from 'lucide-react';
import { Button } from './button';
import { cn } from '@/lib/utils';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  primaryAction?: { label: string; onClick: () => void; icon?: LucideIcon };
  secondaryAction?: { label: string; onClick: () => void; icon?: LucideIcon };
  animation?: 'float' | 'pulse' | 'bounce' | 'none';
  className?: string;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  primaryAction,
  secondaryAction,
  animation = 'float',
  className,
}: EmptyStateProps) {
  const animClass =
    animation === 'float' ? 'animate-empty-float'
      : animation === 'pulse' ? 'animate-empty-pulse'
        : animation === 'bounce' ? 'animate-empty-bounce'
          : '';

  const PrimaryIcon = primaryAction?.icon;
  const SecondaryIcon = secondaryAction?.icon;

  return (
    <div className={cn('flex flex-col items-center justify-center text-center py-16 px-6', className)}>
      <div className={cn('relative mb-5 w-16 h-16 rounded-2xl bg-gradient-to-br from-primary/10 to-primary/5 flex items-center justify-center', animClass)}>
        <Icon className="w-8 h-8 text-primary/70" aria-hidden="true" />
        <span className="absolute inset-0 rounded-2xl ring-1 ring-primary/10" />
      </div>
      <h3 className="font-semibold text-foreground text-base mb-1.5">{title}</h3>
      <p className="text-sm text-muted-foreground max-w-sm mb-6">{description}</p>
      {(primaryAction || secondaryAction) && (
        <div className="flex items-center gap-3 flex-wrap justify-center">
          {secondaryAction && (
            <Button variant="outline" onClick={secondaryAction.onClick}>
              {SecondaryIcon && <SecondaryIcon className="w-4 h-4 mr-2" />}
              {secondaryAction.label}
            </Button>
          )}
          {primaryAction && (
            <Button onClick={primaryAction.onClick}>
              {PrimaryIcon && <PrimaryIcon className="w-4 h-4 mr-2" />}
              {primaryAction.label}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
