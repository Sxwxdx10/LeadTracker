'use client';

import { lazy, Suspense, useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { AuthLink, AuthShell, FormError } from '@/components/auth/AuthShell';
import { useAuth } from '@/contexts/AuthContext';
import { LoginRequest } from '@/types/auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/auth/PasswordInput';
import Loading from '@/components/ui/loading';
import { t } from '@/lib/i18n';

const ErrorBoundaryDemo =
  process.env.NODE_ENV === 'development'
    ? lazy(() => import('@/components/ErrorBoundaryDemo'))
    : null;

export default function LoginPage() {
  const router = useRouter();
  const { login, isAuthenticated, isLoading, error, clearError } = useAuth();
  
  const [formData, setFormData] = useState<LoginRequest>({
    email: '',
    password: '',
    rememberMe: false,
  });
  
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Rediriger si déjà connecté
  useEffect(() => {
    if (isAuthenticated && !isLoading) {
      router.push('/my-day');
    }
  }, [isAuthenticated, isLoading, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    clearError();

    try {
      await login(formData);
      router.push('/my-day');
    } catch {
      // L'erreur est gérée par le contexte d'authentification
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value, type, checked } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
  };

  // Ne pas bloquer l'affichage si le chargement prend trop de temps
  // Afficher le formulaire même pendant le chargement initial
  const [showForm, setShowForm] = useState(false);

  useEffect(() => {
    // Afficher le formulaire après un court délai même si isLoading est true
    const timer = setTimeout(() => {
      setShowForm(true);
    }, 500);
    return () => clearTimeout(timer);
  }, []);

  // Si le chargement prend trop de temps, afficher quand même le formulaire
  if (isLoading && !showForm) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <Loading />
      </div>
    );
  }

  return (
    <AuthShell
      title={t('login.connexionCompte')}
      subtitle={<>{t('login.ou')} <AuthLink href="/register">{t('login.creezNouveauCompte')}</AuthLink></>}
    >
      <form className="space-y-6" onSubmit={handleSubmit}>
        <div className="space-y-4">
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-gray-700">
              {t('login.adresseEmail2')}
            </label>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={formData.email}
              onChange={handleChange}
              className="mt-1"
              placeholder={t('login.emailCom')}
            />
          </div>
          
          <div>
            <label htmlFor="password" className="block text-sm font-medium text-gray-700">
              {t('login.libelleMotPasse')}
            </label>
            <PasswordInput
              id="password"
              name="password"
              autoComplete="current-password"
              required
              value={formData.password}
              onChange={handleChange}
              placeholder={t('login.motPasse')}
            />
          </div>
          
          <div className="flex flex-wrap items-center gap-y-2">
            <input
              id="rememberMe"
              name="rememberMe"
              type="checkbox"
              checked={formData.rememberMe}
              onChange={handleChange}
              className="h-4 w-4 text-brand-600 focus:ring-brand-500 border-gray-300 rounded"
            />
            <label htmlFor="rememberMe" className="ml-2 block text-sm text-gray-900">
              {t('login.seSouvenirMoi')}
            </label>
            <AuthLink href="/forgot-password" className="ml-auto">{t('login.motPasseOublie')}</AuthLink>
          </div>
        </div>

        {error && <FormError>{error}</FormError>}

        <Button
          type="submit"
          loading={isSubmitting}
          loadingText={t('login.connexion')}
          disabled={isSubmitting}
          className="w-full"
        >
          {t('login.seConnecter')}
        </Button>
      </form>
      {/* Composant de test pour l'ErrorBoundary - uniquement en développement */}
      {ErrorBoundaryDemo ? (
        <Suspense fallback={null}>
          <ErrorBoundaryDemo />
        </Suspense>
      ) : null}
    </AuthShell>
  );
}
