import React from 'react';
import { cn } from '@/lib/utils';

interface PageProps {
  title: string;
  /** One short line of facts, never an explanation of the page */
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  wide?: boolean;
  children: React.ReactNode;
}

/** The frame of every signed-in page: a title, what can be done, and the content. */
export function Page({ title, subtitle, actions, wide = false, children }: PageProps) {
  return (
    <div className={cn('mx-auto w-full px-4 py-6 sm:px-6 sm:py-8', wide ? 'max-w-[90rem]' : 'max-w-3xl')}>
      <header className="mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">{title}</h1>
          {subtitle && <p className="mt-0.5 text-sm text-gray-600">{subtitle}</p>}
        </div>
        {actions}
      </header>
      {children}
    </div>
  );
}
