'use client';

import { ReactNode, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import Loading from '@/components/ui/loading';

interface ProtectedRouteProps {
  children: ReactNode;
  requireAuth?: boolean;
  redirectTo?: string;
  /** Where people who are already signed in go, when the page is not for them */
  signedInTo?: string;
}

export default function ProtectedRoute({ 
  children, 
  requireAuth = true, 
  redirectTo = '/login',
  signedInTo = '/my-day'
}: ProtectedRouteProps) {
  const { isAuthenticated, isLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading) {
      if (requireAuth && !isAuthenticated) {
        router.push(redirectTo);
      } else if (!requireAuth && isAuthenticated) {
        router.push(signedInTo);
      }
    }
  }, [isAuthenticated, isLoading, requireAuth, redirectTo, signedInTo, router]);

  // Afficher le loading pendant la vérification
  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loading />
      </div>
    );
  }

  // Si on exige l'authentification et que l'utilisateur n'est pas connecté
  if (requireAuth && !isAuthenticated) {
    return null; // La redirection se fera via useEffect
  }

  // Si on n'exige pas l'authentification et que l'utilisateur est connecté
  if (!requireAuth && isAuthenticated) {
    return null; // La redirection se fera via useEffect
  }

  return <>{children}</>;
}
