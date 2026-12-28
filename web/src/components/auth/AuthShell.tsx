'use client';

import React from 'react';
import Link from 'next/link';
import { LanguageSelector } from '@/components/LanguageSelector';
import ProtectedRoute from '@/components/auth/ProtectedRoute';
import { Logo } from '@/components/ui/logo';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';

interface AuthShellProps {
  title: string;
  subtitle?: React.ReactNode;
  /** For the links of our emails: they open in a browser that may be signed in already */
  alsoSignedIn?: boolean;
  /** Where people go once they are signed in */
  signedInTo?: string;
  children?: React.ReactNode;
}

/** The frame of the pages before sign-in: the logo, one title, one thing to do. It stays light, the sign-in page uses it. */
export function AuthShell({ title, subtitle, alsoSignedIn = false, signedInTo = '/my-day', children }: AuthShellProps) {
  const page = (
    <>
      <header className="flex items-center justify-between px-4 py-3 sm:px-6">
        <Link href="/" prefetch={false} aria-label={t('login.retourPageAccueil')}>
          <Logo />
        </Link>
        <LanguageSelector showFlag={false} />
      </header>
      <main className="mx-auto w-full max-w-sm px-4 pb-16 pt-8 sm:pt-16">
        <h1 className="text-2xl font-bold tracking-tight text-gray-900">{title}</h1>
        {subtitle && <div className="mt-2 text-sm text-gray-600">{subtitle}</div>}
        <div className="mt-8">{children}</div>
      </main>
    </>
  );
  return alsoSignedIn ? page : <ProtectedRoute requireAuth={false} signedInTo={signedInTo}>{page}</ProtectedRoute>;
}

export function AuthLink({ className, ...props }: React.ComponentProps<typeof Link>) {
  return <Link prefetch={false} className={cn('text-sm font-medium text-brand-800 underline-offset-4 hover:underline', className)} {...props} />;
}

export function FormError({ children }: { children: React.ReactNode }) {
  return (
    <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-3">
      <p className="text-sm text-red-600">{children}</p>
    </div>
  );
}
