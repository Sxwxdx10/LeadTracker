import * as React from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

interface FieldProps {
  id: string;
  label: string;
  error?: string | undefined;
  className?: string;
  children: React.ReactNode;
}

/** A label, its field, and what is wrong with it. */
export function Field({ id, label, error, className, children }: FieldProps) {
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-gray-800">{label}</label>
      {children}
      {error && <p id={`${id}-error`} className="mt-1 text-sm text-red-600">{error}</p>}
    </div>
  );
}

/** The browser's own list: it is the easiest one to use on a phone. */
export const NativeSelect = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, ...props }, ref) => (
    <select
      ref={ref}
      className={cn(
        'h-10 w-full rounded-md border border-input bg-white px-3 text-sm text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50',
        className
      )}
      {...props}
    />
  )
);
NativeSelect.displayName = 'NativeSelect';

interface MoreFieldsProps {
  label: string;
  /** Opened on its own when something in it has to be fixed */
  forceOpen?: boolean;
  children: React.ReactNode;
}

/** The fields that most people leave empty, folded away. */
export function MoreFields({ label, forceOpen = false, children }: MoreFieldsProps) {
  const [isOpen, setIsOpen] = React.useState(false);
  const contentId = React.useId();
  const shown = isOpen || forceOpen;

  return (
    <div>
      <button
        type="button"
        aria-expanded={shown}
        aria-controls={contentId}
        onClick={() => setIsOpen(!shown)}
        className="flex items-center gap-1 rounded-md py-1 text-sm font-medium text-brand-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ChevronDown className={cn('h-4 w-4 transition-transform', shown && 'rotate-180')} aria-hidden="true" />
        {label}
      </button>
      <div id={contentId} hidden={!shown} className="mt-4 space-y-4">{children}</div>
    </div>
  );
}
