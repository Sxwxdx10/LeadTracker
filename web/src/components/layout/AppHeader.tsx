'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Logo } from '@/components/ui/logo';
import { usePathname } from 'next/navigation';
import { UserGroupIcon, ChartBarIcon, Cog6ToothIcon, PresentationChartLineIcon, CalendarIcon, CheckCircleIcon } from '@heroicons/react/24/outline';
import UserMenu from '@/components/auth/UserMenu';
import { NotificationCenter } from '@/components/notifications/NotificationCenter';
import { useAuth } from '@/contexts/AuthContext';
import { cn } from '@/lib/utils';
import { t } from '@/lib/i18nScreens';

interface AppHeaderProps {
  title?: string;
  description?: string;
  actions?: React.ReactNode;
}

export const AppHeader: React.FC<AppHeaderProps> = ({ title, description, actions }) => {
  const pathname = usePathname();
  const { user, isAuthenticated } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  // Ne pas afficher si non authentifié
  if (!isAuthenticated) {
    return null;
  }

  // Vérifier si l'utilisateur a le rôle admin
  const isAdmin = user?.roles?.some(role => role.toLowerCase() === 'admin') || false;

  const navigation = [
    {
      name: t('common.maJournee'),
      href: '/my-day',
      icon: CalendarIcon,
      current: pathname.startsWith('/my-day'),
    },
    {
      name: t('common.taches'),
      href: '/tasks',
      icon: CheckCircleIcon,
      current: pathname.startsWith('/tasks'),
    },
    {
      name: t('common.leads'),
      href: '/leads',
      icon: ChartBarIcon,
      current: pathname.startsWith('/leads'),
    },
    {
      name: t('navigation.analytics'),
      href: '/analytics',
      icon: PresentationChartLineIcon,
      current: pathname.startsWith('/analytics'),
    },
    {
      name: t('navigation.utilisateurs'),
      href: '/users',
      icon: UserGroupIcon,
      current: pathname.startsWith('/users'),
      adminOnly: true,
    },
    {
      name: t('common.parametres'),
      href: '/settings/organization',
      icon: Cog6ToothIcon,
      current: pathname.startsWith('/settings'),
      adminOnly: true,
    },
  ];

  const visibleNavigation = navigation.filter(item => !item.adminOnly || isAdmin);

  return (
    <div className="w-full bg-white shadow-sm border-b border-gray-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Logo et navigation */}
          <div className="flex items-center space-x-8">
            {/* Logo/Brand */}
            <Link 
              href="/leads" 
              className="flex items-center"
            >
              <Logo />
            </Link>

            {/* Navigation */}
            <nav className="hidden md:flex space-x-6">
              {visibleNavigation.map((item) => (
                <Link
                  key={item.name}
                  href={item.href}
                  className={cn(
                    'flex items-center space-x-2 px-3 py-2 text-sm font-medium rounded-md transition-colors',
                    item.current
                      ? 'text-brand-600 bg-brand-50'
                      : 'text-gray-600 hover:text-gray-900 hover:bg-secondary-50'
                  )}
                >
                  <item.icon className="h-4 w-4" />
                  <span>{item.name}</span>
                </Link>
              ))}
            </nav>
          </div>

          {/* Actions et menu utilisateur */}
          <div className="flex items-center space-x-4">
            {actions}
            <NotificationCenter />
            <UserMenu />
            <button
              type="button"
              className="md:hidden rounded-md border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700"
              aria-expanded={mobileOpen}
              aria-controls="mobile-navigation"
              onClick={() => setMobileOpen(open => !open)}
            >
              {t('navigation.menu')}
            </button>
          </div>
        </div>
        {mobileOpen && (
          <nav id="mobile-navigation" className="md:hidden border-t border-gray-100 py-3 space-y-1">
            {visibleNavigation.map((item) => (
              <Link
                key={item.name}
                href={item.href}
                className="flex items-center space-x-2 px-3 py-2 text-sm font-medium text-gray-700"
                onClick={() => setMobileOpen(false)}
              >
                <item.icon className="h-4 w-4" />
                <span>{item.name}</span>
              </Link>
            ))}
          </nav>
        )}
      </div>

      {/* Titre et description de la page */}
      {(title || description) && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 border-t border-gray-100">
          <div>
            {title && (
              <h1 className="text-2xl font-bold text-gray-900">{title}</h1>
            )}
            {description && (
              <p className="text-sm text-gray-600 mt-1">{description}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const MobileNavigation: React.FC = () => {
  return null;
};
