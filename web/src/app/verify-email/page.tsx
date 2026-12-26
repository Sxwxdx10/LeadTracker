'use client';

import { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { authApi } from '@/lib/auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import ProtectedRoute from '@/components/auth/ProtectedRoute';
import { toast } from 'react-hot-toast';
import { plural, t } from '@/lib/i18nScreens';

type VerificationStatus = 'loading' | 'success' | 'error' | 'expired' | 'invalid';

function VerifyEmailForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  
  const [status, setStatus] = useState<VerificationStatus>('loading');
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState<string>('');
  const [organizationDomain, setOrganizationDomain] = useState<string>('');
  const [isResending, setIsResending] = useState(false);
  const [redirectCountdown, setRedirectCountdown] = useState<number | null>(null);

  // Vérification automatique au chargement de la page
  useEffect(() => {
    const verifyEmail = async () => {
      const emailParam = searchParams.get('email');
      const tokenParam = searchParams.get('token');
      
      if (!emailParam || !tokenParam) {
        setStatus('invalid');
        setError(t('verifyEmail.lienVerificationInvalideParametresManquants'));
        return;
      }

      const decodedEmail = decodeURIComponent(emailParam);
      const decodedToken = decodeURIComponent(tokenParam);
      
      setEmail(decodedEmail);

      try {
        await authApi.verifyEmail({
          email: decodedEmail,
          token: decodedToken,
        });
        
        setStatus('success');
        toast.success(t('verifyEmail.emailVerifieSucces'));
        
        // Démarrer le compte à rebours pour la redirection
        setRedirectCountdown(5);
      } catch (error: any) {
        console.error('Email verification error:', error);
        
        if (error.response?.status === 400) {
          setStatus('expired');
          setError(t('verifyEmail.lienVerificationExpireOuInvalide'));
        } else if (error.response?.status === 409) {
          setStatus('success'); // Email déjà vérifié
          toast(t('verifyEmail.emailDejaVerifie'), { 
            icon: 'ℹ️',
            style: {
              borderColor: '#3b82f6',
              color: '#1e40af',
            },
          });
          setRedirectCountdown(3);
        } else {
          setStatus('error');
          const errorMessage = error.response?.data?.message || 
            error.response?.data?.errors?.[0]?.description ||
            t('verifyEmail.erreurSurvenueLorsVerificationEmail');
          setError(errorMessage);
        }
      }
    };

    verifyEmail();
  }, [searchParams]);

  // Gestion du compte à rebours pour la redirection
  useEffect(() => {
    if (redirectCountdown === null) return;

    if (redirectCountdown <= 0) {
      router.push('/login');
      return;
    }

    const timer = setTimeout(() => {
      setRedirectCountdown(redirectCountdown - 1);
    }, 1000);

    return () => clearTimeout(timer);
  }, [redirectCountdown, router]);

  // Fonction pour renvoyer l'email de vérification
  const handleResendVerification = async () => {
    if (!email || !organizationDomain.trim()) {
      toast.error(t('verifyEmail.veuillezSaisirIdentifiantOrganisation'));
      return;
    }

    setIsResending(true);
    setError(null);

    try {
      await authApi.resendVerificationEmail({
        email,
        organizationDomain: organizationDomain.trim(),
      });
      
      toast.success(t('verifyEmail.emailVerificationRenvoye'));
      setStatus('loading'); // Retour à l'état de chargement
    } catch (error: any) {
      const errorMessage = error.response?.data?.message || 
        error.response?.data?.errors?.[0]?.description ||
        t('verifyEmail.erreurLorsEnvoiEmailVerification');
      
      setError(errorMessage);
      toast.error(errorMessage);
    } finally {
      setIsResending(false);
    }
  };

  // Affichage pendant le chargement
  if (status === 'loading') {
    return (
      <ProtectedRoute requireAuth={false}>
        <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
          <div className="max-w-md w-full space-y-8">
            <div className="text-center">
              <div className="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-brand-100">
                <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-brand-600"></div>
              </div>
              <h2 className="mt-6 text-center text-3xl font-extrabold text-gray-900">
                {t('verifyEmail.verificationCours')}
              </h2>
              <p className="mt-2 text-center text-sm text-gray-600">
                {t('verifyEmail.nousVerifionsAdresseEmailVeuillez')}
              </p>
            </div>
          </div>
        </div>
      </ProtectedRoute>
    );
  }

  // Affichage de succès avec redirection
  if (status === 'success') {
    return (
      <ProtectedRoute requireAuth={false}>
        <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
          <div className="max-w-md w-full space-y-8">
            <div className="text-center">
              <div className="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-green-100">
                <svg
                  className="h-6 w-6 text-green-600"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M5 13l4 4L19 7"
                  />
                </svg>
              </div>
              <h2 className="mt-6 text-center text-3xl font-extrabold text-gray-900">
                {t('verifyEmail.emailVerifie')}
              </h2>
              <p className="mt-2 text-center text-sm text-gray-600">
                {t('verifyEmail.adresseEmail')} <strong>{email}</strong> {t('verifyEmail.eteVerifieeSucces')}
              </p>
              {redirectCountdown !== null && (
                <p className="mt-4 text-center text-sm text-gray-500">
                  {t('verifyEmail.redirectionAutomatiqueVersPageConnexion', { redirectCountdown, s: plural(redirectCountdown) })}
                </p>
              )}
            </div>

            <div className="space-y-4">
              <Button
                onClick={() => router.push('/login')}
                className="w-full"
              >
                {t('verifyEmail.seConnecterMaintenant')}
              </Button>
              
              <div className="text-center">
                <Link
                  href="/leads"
                  className="text-sm text-brand-600 hover:text-brand-500"
                >
                  {t('verifyEmail.allerTableauBord')}
                </Link>
              </div>
            </div>
          </div>
        </div>
      </ProtectedRoute>
    );
  }

  // Affichage d'erreur avec option de renvoi
  return (
    <ProtectedRoute requireAuth={false}>
      <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
        <div className="max-w-md w-full space-y-8">
          <div className="text-center">
            <div className="mx-auto flex items-center justify-center h-12 w-12 rounded-full bg-red-100">
              <svg
                className="h-6 w-6 text-red-600"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
            </div>
            <h2 className="mt-6 text-center text-3xl font-extrabold text-gray-900">
              {status === 'invalid' ? t('common.lienInvalide') : 
               status === 'expired' ? t('verifyEmail.lienExpire') : t('verifyEmail.erreurVerification')}
            </h2>
            <p className="mt-2 text-center text-sm text-gray-600">
              {error || t('verifyEmail.erreurSurvenueLorsVerificationEmail2')}
            </p>
          </div>

          {/* Formulaire de renvoi d'email */}
          {(status === 'expired' || status === 'error') && (
            <div className="mt-8 space-y-6">
              <div>
                <h3 className="text-lg font-medium text-gray-900 text-center mb-4">
                  {t('verifyEmail.renvoyerEmailVerification')}
                </h3>
                
                <div className="space-y-4">
                  <div>
                    <label htmlFor="email" className="block text-sm font-medium text-gray-700">
                      {t('login.adresseEmail2')}
                    </label>
                    <Input
                      id="email"
                      name="email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="mt-1 bg-gray-50"
                      placeholder={t('login.emailCom')}
                      disabled={true}
                    />
                    <p className="mt-1 text-xs text-gray-500">
                      {t('common.adresseEmailNePeutPas')}
                    </p>
                  </div>
                  
                  <div>
                    <label htmlFor="organizationDomain" className="block text-sm font-medium text-gray-700">
                      {t('common.identifiantOrganisation')}
                    </label>
                    <Input
                      id="organizationDomain"
                      name="organizationDomain"
                      type="text"
                      value={organizationDomain}
                      onChange={(e) => setOrganizationDomain(e.target.value)}
                      className="mt-1"
                      placeholder={t('login.demoCorp')}
                      disabled={isResending}
                      required
                    />
                    <p className="mt-1 text-xs text-gray-500">
                      {t('login.identifiantOrganisationExDemoCorp')}
                    </p>
                  </div>
                </div>

                <div className="mt-6">
                  <Button
                    onClick={handleResendVerification}
                    disabled={isResending || !organizationDomain.trim()}
                    className="w-full"
                  >
                    {isResending ? t('common.envoiCours') : t('verifyEmail.renvoyerEmailVerification')}
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* Navigation */}
          <div className="flex items-center justify-center space-x-4 text-sm">
            <Link
              href="/login"
              className="font-medium text-brand-600 hover:text-brand-500"
            >
              {t('common.retourConnexion')}
            </Link>
            <span className="text-gray-300">•</span>
            <Link
              href="/register"
              className="font-medium text-brand-600 hover:text-brand-500"
            >
              {t('common.creerNouveauCompte')}
            </Link>
          </div>
        </div>
      </div>
    </ProtectedRoute>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={
      <ProtectedRoute requireAuth={false}>
        <div className="min-h-screen flex items-center justify-center bg-gray-50">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-600"></div>
        </div>
      </ProtectedRoute>
    }>
      <VerifyEmailForm />
    </Suspense>
  );
}
