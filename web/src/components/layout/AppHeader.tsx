'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CalendarIcon, ChartBarIcon, CheckCircleIcon, Cog6ToothIcon, ViewColumnsIcon } from '@heroicons/react/24/outline';
import UserMenu from '@/components/auth/UserMenu';
import { NotificationCenter } from '@/components/notifications/NotificationCenter';
import { Logo } from '@/components/ui/logo';
import { useAuth } from '@/contexts/AuthContext';
import { t } from '@/lib/i18nScreens';
import { cn } from '@/lib/utils';

/** The logo, the main pages and the account. On a phone, the pages are a bar at the bottom, under the thumb. */
export const AppHeader: React.FC = () => {
  const pathname = usePathname();
  const { user, isAuthenticated } = useAuth();

  if (!isAuthenticated) {
    return null;
  }

  const isAdmin = user?.roles?.some((role) => role.toLowerCase() === 'admin') ?? false;

  const pages = [
    { name: t('common.maJournee'), href: '/my-day', icon: CalendarIcon, paths: ['/my-day'] },
    { name: t('common.leads'), href: '/leads', icon: ViewColumnsIcon, paths: ['/leads', '/kanban'] },
    { name: t('common.taches'), href: '/tasks', icon: CheckCircleIcon, paths: ['/tasks'] },
    { name: t('navigation.analytics'), href: '/analytics', icon: ChartBarIcon, paths: ['/analytics'] },
    ...(isAdmin
      ? [{ name: t('common.parametres'), href: '/settings/organization', icon: Cog6ToothIcon, paths: ['/settings', '/users'] }]
      : []),
  ];

  return (
    <header className="w-full border-b border-gray-200 bg-white">
      <div className="mx-auto flex h-14 max-w-[90rem] items-center gap-6 px-4 sm:px-6">
        <Link href="/my-day" className="flex items-center">
          <Logo />
        </Link>

        <nav
          aria-label={t('navigation.principale')}
          className="fixed inset-x-0 bottom-0 z-40 flex border-t border-gray-200 bg-white pb-[env(safe-area-inset-bottom)] md:static md:z-auto md:gap-1 md:border-0 md:pb-0"
        >
          {pages.map(({ name, href, icon: Icon, paths }) => {
            const current = paths.some((path) => pathname.startsWith(path));
            return (
              <Link
                key={href}
                href={href}
                aria-current={current ? 'page' : undefined}
                className={cn(
                  'flex min-w-0 flex-1 flex-col items-center gap-0.5 px-1 py-2 text-[11px] font-medium transition-colors md:flex-none md:flex-row md:gap-2 md:rounded-md md:px-3 md:text-sm',
                  current ? 'text-brand-800 md:bg-brand-50' : 'text-gray-600 hover:text-gray-900 md:hover:bg-gray-100'
                )}
              >
                <Icon className="h-5 w-5 md:h-4 md:w-4" aria-hidden="true" />
                <span className="max-w-full truncate">{name}</span>
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-3">
          <NotificationCenter />
          <UserMenu />
        </div>
      </div>
    </header>
  );
};
