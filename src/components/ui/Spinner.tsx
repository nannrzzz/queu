import { Loader2 } from 'lucide-react';

type SpinnerProps = {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  label?: string;
};

const sizeClasses: Record<NonNullable<SpinnerProps['size']>, string> = {
  sm: 'h-4 w-4',
  md: 'h-5 w-5',
  lg: 'h-6 w-6',
};

export default function Spinner({ size = 'md', className = '', label = 'Loading' }: SpinnerProps) {
  return (
    <div className={`flex w-full justify-center ${className}`.trim()}>
      <Loader2 className={`${sizeClasses[size]} animate-spin text-muted-foreground`} aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </div>
  );
}
