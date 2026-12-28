'use client';

import { useState } from 'react';
import { EyeIcon, EyeSlashIcon } from '@heroicons/react/24/outline';
import { Input, type InputProps } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { t } from '@/lib/i18n';

/** A password that can be read while it is typed, so that nobody has to type it twice. */
export function PasswordInput({ className, ...props }: Omit<InputProps, 'type'>) {
  const [isShown, setIsShown] = useState(false);
  const Icon = isShown ? EyeSlashIcon : EyeIcon;

  return (
    <div className="relative mt-1">
      <Input {...props} type={isShown ? 'text' : 'password'} className={cn('pr-11', className)} />
      <button
        type="button"
        onClick={() => setIsShown(!isShown)}
        aria-label={isShown ? t('login.masquerMotPasse') : t('login.afficherMotPasse')}
        className="absolute right-0 top-0 flex h-10 w-11 items-center justify-center rounded-md text-gray-500 hover:text-gray-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
      >
        <Icon className="h-5 w-5" aria-hidden="true" />
      </button>
    </div>
  );
}
