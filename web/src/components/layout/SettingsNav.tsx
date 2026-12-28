'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { t } from '@/lib/i18nScreens';
import { cn } from '@/lib/utils';

/** The four settings pages side by side. Only administrators have more than one. */
export function SettingsNav() {
  const pathname = usePathname();
  const { user, isLoading } = useAuth();
  // Keeps the place of the links until the session is known, so that the page does not move under a click
  if (!user && isLoading) {
    return (
      <div data-testid="settings-nav-placeholder" aria-hidden="true" className="border-b border-gray-200 bg-white">
        <div className="border-b-2 border-transparent py-3 text-sm">&nbsp;</div>
      </div>
    );
  }
  if (!user?.roles?.some((role) => role.toLowerCase() === 'admin')) return null;

  const sections = [
    { href: '/settings/organization', name: t('settings.organisation') },
    { href: '/settings/stages', name: t('settings.etapes') },
    { href: '/users', name: t('settings.equipe') },
    { href: '/settings/assistants', name: t('assistants.titre') },
  ];

  return (
    <nav aria-label={t('settings.sections')} className="border-b border-gray-200 bg-white">
      <div className="mx-auto flex max-w-3xl gap-1 overflow-x-auto px-2 sm:px-4">
        {sections.map(({ href, name }) => {
          const current = pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={current ? 'page' : undefined}
              className={cn(
                'whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition-colors',
                current ? 'border-brand-700 text-brand-800' : 'border-transparent text-gray-600 hover:text-gray-900'
              )}
            >
              {name}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
