'use client';

import React, { Suspense, lazy, useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { usePathname } from 'next/navigation';
import { LanguageSelector } from '@/components/LanguageSelector';

// The header pulls notifications, date-fns, and icon packs that login does not use.
const AppHeader = lazy(() => import('./AppHeader').then((mod) => ({ default: mod.AppHeader })));

/** Keeps the place of the header while it loads. Without it, the page moves down when the header comes, sometimes under a click. */
const HeaderPlaceholder = () => (
  <div data-testid="header-placeholder" aria-hidden="true" className="w-full bg-white shadow-sm border-b border-gray-200">
    <div className="h-16" />
  </div>
);

interface MainLayoutProps {
  children: React.ReactNode;
}

export const MainLayout: React.FC<MainLayoutProps> = ({ children }) => {
  const { isAuthenticated } = useAuth();
  const pathname = usePathname();
  const [isMounted, setIsMounted] = useState(false);

  // Ne pas afficher le header sur les pages d'authentification
  const authPages = ['/login', '/register', '/forgot-password'];
  const isAuthPage = authPages.some(page => pathname?.startsWith(page));
  const showHeader = isMounted && !isAuthPage && isAuthenticated;

  // These pages have no header to hold the choice of language
  const isPageWithoutHeader = ['/register', '/forgot-password', '/reset-password', '/verify-email'].some(page => pathname?.startsWith(page));

  useEffect(() => {
    setIsMounted(true);
  }, []);

  return (
    <>
      {showHeader ? (
        <Suspense fallback={<HeaderPlaceholder />}>
          <AppHeader />
        </Suspense>
      ) : null}
      {isPageWithoutHeader && !showHeader && <LanguageSelector showFlag={false} className="absolute right-4 top-4 z-10" />}
      {children}
    </>
  );
};
