'use client';

import { CheckCircleIcon } from '@heroicons/react/24/solid';
import { passwordRules } from '@/lib/password';
import { cn } from '@/lib/utils';

/** What the password still needs, checked off while it is typed. */
export function PasswordRules({ id, password }: { id: string; password: string }) {
  return (
    <ul id={id} className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
      {passwordRules(password).map(({ label, isMet }) => (
        <li key={label} className={cn('flex items-center gap-1', isMet ? 'text-brand-800' : 'text-gray-600')}>
          <CheckCircleIcon className={cn('h-4 w-4 flex-shrink-0', !isMet && 'text-gray-300')} aria-hidden="true" />
          {label}
        </li>
      ))}
    </ul>
  );
}
