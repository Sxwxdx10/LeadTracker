'use client';

import { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { authApi } from '@/lib/auth';
import { ConfirmResetPasswordRequest } from '@/types/auth';
import { Button } from '@/components/ui/button';
import Loading from '@/components/ui/loading';
import { AuthLink, AuthShell, FormError } from '@/components/auth/AuthShell';
import { PasswordInput } from '@/components/auth/PasswordInput';
import { PasswordRules } from '@/components/auth/PasswordRules';
import { toast } from 'react-hot-toast';
import { missingPasswordRules } from '@/lib/password';
import { t } from '@/lib/i18nScreens';

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  
  const [formData, setFormData] = useState<Omit<ConfirmResetPasswordRequest, 'confirmPassword'>>({
    email: '',
    token: '',
    newPassword: '',
  });
  
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [formErrors, setFormErrors] = useState<{
    email?: string;
    newPassword?: string;
  }>({});

  // Extraire les paramètres de l'URL au chargement
  useEffect(() => {
    const email = searchParams.get('email');
    const token = searchParams.get('token');
    
    if (!email || !token) {
      setTokenError(t('resetPassword.lienReinitialisationInvalideVeuillezDemander'));
      return;
    }

    setFormData(prev => ({
      ...prev,
      email: decodeURIComponent(email),
      token: decodeURIComponent(token),
    }));
  }, [searchParams]);

  // Validation côté client
  const validateForm = (): boolean => {
    const errors: typeof formErrors = {};
    
    // Validation email
    if (!formData.email.trim()) {
      errors.email = t('common.adresseEmailRequise');
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      errors.email = t('common.veuillezSaisirAdresseEmailValide');
    }
    
    // Validation nouveau mot de passe
    if (!formData.newPassword.trim()) {
      errors.newPassword = t('resetPassword.nouveauMotPasseRequis');
    } else {
      const strengthErrors = missingPasswordRules(formData.newPassword);
      if (strengthErrors.length > 0) {
        errors.newPassword = t('resetPassword.motPasseTropFaible', { strengthErrors: strengthErrors.join(', ') });
      }
    }
    
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Vérifier si le token est valide
    if (tokenError) {
      return;
    }
    
    // Réinitialiser les erreurs
    setError(null);
    setFormErrors({});
    
    // Valider le formulaire
    if (!validateForm()) {
      return;
    }

    setIsSubmitting(true);

    try {
      await authApi.confirmPasswordReset({ ...formData, confirmPassword: formData.newPassword });
      setIsSuccess(true);
      toast.success(t('resetPassword.motPasseReinitialiseSucces'));
    } catch (error: any) {
      let errorMessage = t('resetPassword.erreurSurvenueLorsReinitialisationMot');
      
      if (error.response?.status === 400) {
        errorMessage = t('resetPassword.lienReinitialisationInvalideOuExpire');
      } else if (error.response?.data?.message) {
        errorMessage = error.response.data.message;
      } else if (error.response?.data?.errors?.[0]?.description) {
        errorMessage = error.response.data.errors[0].description;
      }
      
      setError(errorMessage);
      toast.error(errorMessage);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value,
    }));
    
    // Nettoyer l'erreur du champ quand l'utilisateur commence à taper
    if (formErrors[name as keyof typeof formErrors]) {
      setFormErrors(prev => ({
        ...prev,
        [name]: undefined,
      }));
    }
  };

  if (tokenError) {
    return (
      <AuthShell alsoSignedIn title={t('common.lienInvalide')} subtitle={tokenError}>
        <div className="space-y-6">
          <Button onClick={() => router.push('/forgot-password')} className="w-full">{t('resetPassword.demanderNouveauLien')}</Button>
          <AuthLink href="/login">{t('common.retourConnexion')}</AuthLink>
        </div>
      </AuthShell>
    );
  }

  if (isSuccess) {
    return (
      <AuthShell alsoSignedIn title={t('resetPassword.motPasseReinitialise')} subtitle={t('resetPassword.pouvezMaintenantConnecterNouveauMot')}>
        <Button onClick={() => router.push('/login')} className="w-full">{t('login.seConnecter')}</Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell alsoSignedIn title={t('common.nouveauMotPasse')} subtitle={formData.email}>
      <form className="space-y-6" onSubmit={handleSubmit}>
        <div>
          <label htmlFor="newPassword" className="block text-sm font-medium text-gray-700">
            {t('resetPassword.nouveauMotPasse')}
          </label>
          <PasswordInput
            id="newPassword"
            name="newPassword"
            autoComplete="new-password"
            required
            value={formData.newPassword}
            onChange={handleChange}
            disabled={isSubmitting}
            aria-describedby="password-rules"
          />
          <PasswordRules id="password-rules" password={formData.newPassword} />
          {formErrors.newPassword && <p className="mt-1 text-sm text-red-600">{formErrors.newPassword}</p>}
        </div>

        {error && <FormError>{error}</FormError>}

        <Button type="submit" disabled={isSubmitting} className="w-full">
          {isSubmitting ? t('resetPassword.reinitialisation') : t('resetPassword.reinitialiserMotPasse')}
        </Button>
        <AuthLink href="/forgot-password">{t('resetPassword.nouveauLienReinitialisation')}</AuthLink>
      </form>
    </AuthShell>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<Loading className="min-h-screen" />}>
      <ResetPasswordForm />
    </Suspense>
  );
}
