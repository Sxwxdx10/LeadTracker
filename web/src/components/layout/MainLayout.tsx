'use client';

import React, { Suspense, lazy, useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { usePathname } from 'next/navigation';

// The header pulls notifications, date-fns, and icon packs that login does not use.
const AppHeader = lazy(() => import('./AppHeader').then((mod) => ({ default: mod.AppHeader })));

/** Keeps the place of the header until it is there. Without it, the page moves down when the header comes, sometimes under a click. */
const HeaderPlaceholder = () => (
  <div data-testid="header-placeholder" aria-hidden="true" className="w-full border-b border-gray-200 bg-white">
    <div className="h-14" />
  </div>
);

interface MainLayoutProps {
  children: React.ReactNode;
}

export const MainLayout: React.FC<MainLayoutProps> = ({ children }) => {
  const { isAuthenticated, isLoading } = useAuth();
  const pathname = usePathname();
  const [isMounted, setIsMounted] = useState(false);

  // Ne pas afficher le header sur les pages d'authentification
  const authPages = ['/login', '/register', '/forgot-password'];
  const isAuthPage = authPages.some(page => pathname?.startsWith(page));
  const showHeader = isMounted && !isAuthPage && isAuthenticated;

  // The page is already there, and can be clicked, before the session is known
  const isPublicPage = isAuthPage || pathname === '/' || ['/reset-password', '/verify-email'].some(page => pathname?.startsWith(page));
  const expectsHeader = !showHeader && isLoading && !isPublicPage;

  useEffect(() => {
    setIsMounted(true);
  }, []);

  return (
    <>
      {showHeader ? (
        <Suspense fallback={<HeaderPlaceholder />}>
          <AppHeader />
        </Suspense>
      ) : expectsHeader ? <HeaderPlaceholder /> : null}
      {/* On a phone, the navigation is a bar over the bottom of the page */}
      <div className={showHeader || expectsHeader ? 'pb-20 md:pb-0' : undefined}>{children}</div>
    </>
  );
};
