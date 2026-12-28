'use client';

import { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { authApi } from '@/lib/auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AuthLink, AuthShell } from '@/components/auth/AuthShell';
import Loading from '@/components/ui/loading';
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
          toast(t('verifyEmail.emailDejaVerifie'));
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

  if (status === 'loading') {
    return (
      <AuthShell title={t('verifyEmail.verificationCours')}>
        <Loading />
      </AuthShell>
    );
  }

  if (status === 'success') {
    return (
      <AuthShell
        title={t('verifyEmail.emailVerifie')}
        subtitle={redirectCountdown !== null &&
          t('verifyEmail.redirectionAutomatiqueVersPageConnexion', { redirectCountdown, s: plural(redirectCountdown) })}
      >
        <Button onClick={() => router.push('/login')} className="w-full">{t('verifyEmail.seConnecterMaintenant')}</Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={status === 'invalid' ? t('common.lienInvalide')
        : status === 'expired' ? t('verifyEmail.lienExpire') : t('verifyEmail.erreurVerification')}
      subtitle={error || t('verifyEmail.erreurSurvenueLorsVerificationEmail2')}
    >
      <div className="space-y-6">
        {status !== 'invalid' && (
          <>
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
              <p className="mt-1 text-xs text-gray-600">{t('login.identifiantOrganisationExDemoCorp')}</p>
            </div>
            <Button onClick={handleResendVerification} disabled={isResending || !organizationDomain.trim()} className="w-full">
              {isResending ? t('common.envoiCours') : t('verifyEmail.renvoyerEmailVerification')}
            </Button>
          </>
        )}
        <AuthLink href="/login">{t('common.retourConnexion')}</AuthLink>
      </div>
    </AuthShell>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<Loading className="min-h-screen" />}>
      <VerifyEmailForm />
    </Suspense>
  );
}
