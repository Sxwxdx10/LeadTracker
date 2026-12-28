'use client';

import React, { Suspense, lazy, useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { usePathname } from 'next/navigation';

// The header pulls notifications, date-fns, and icon packs that login does not use.
const AppHeader = lazy(() => import('./AppHeader').then((mod) => ({ default: mod.AppHeader })));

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

  useEffect(() => {
    setIsMounted(true);
  }, []);

  return (
    <>
      {showHeader ? (
        <Suspense fallback={null}>
          <AppHeader />
        </Suspense>
      ) : null}
      {/* On a phone, the navigation is a bar over the bottom of the page */}
      <div className={showHeader ? 'pb-20 md:pb-0' : undefined}>{children}</div>
    </>
  );
};
