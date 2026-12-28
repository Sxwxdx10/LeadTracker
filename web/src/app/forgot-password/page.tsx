'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { authApi } from '@/lib/auth';
import { ResetPasswordRequest } from '@/types/auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AuthLink, AuthShell, FormError } from '@/components/auth/AuthShell';
import { toast } from 'react-hot-toast';
import { t } from '@/lib/i18nScreens';

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [formData, setFormData] = useState<ResetPasswordRequest>({
    email: '',
  });
  
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formErrors, setFormErrors] = useState<{
    email?: string;
  }>({});

  // Validation côté client
  const validateForm = (): boolean => {
    const errors: typeof formErrors = {};
    
    // Validation email
    if (!formData.email.trim()) {
      errors.email = t('common.adresseEmailRequise');
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      errors.email = t('common.veuillezSaisirAdresseEmailValide');
    }
    
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Réinitialiser les erreurs
    setError(null);
    setFormErrors({});
    
    // Valider le formulaire
    if (!validateForm()) {
      return;
    }

    setIsSubmitting(true);

    try {
      await authApi.requestPasswordReset(formData);
      setIsSuccess(true);
      toast.success(t('forgotPassword.instructionsReinitialisationEnvoyees'));
    } catch (error: any) {
      const errorMessage = error.response?.data?.message || 
        error.response?.data?.errors?.[0]?.description ||
        t('forgotPassword.erreurSurvenueLorsEnvoiDemande');
      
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

  if (isSuccess) {
    return (
      <AuthShell
        title={t('forgotPassword.emailEnvoye')}
        subtitle={<>{t('forgotPassword.nousAvonsEnvoyeInstructionsReinitialisation')} <strong>{formData.email}</strong></>}
      >
        <div className="space-y-6">
          <p className="text-sm text-gray-600">{t('forgotPassword.siNeRecevezPasEmail')}</p>
          <Button onClick={() => router.push('/login')} className="w-full">{t('common.retourConnexion')}</Button>
          <button
            type="button"
            onClick={() => {
              setIsSuccess(false);
              setFormData({ email: '', organizationDomain: '' });
            }}
            className="text-sm font-medium text-brand-800 hover:underline"
          >
            {t('forgotPassword.envoyerAutreAdresse')}
          </button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title={t('forgotPassword.motPasseOublie')} subtitle={t('forgotPassword.saisissezAdresseEmail')}>
      <form className="space-y-6" onSubmit={handleSubmit}>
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
            error={Boolean(formErrors.email)}
            className="mt-1"
            placeholder={t('login.emailCom')}
            disabled={isSubmitting}
          />
          {formErrors.email && <p className="mt-1 text-sm text-red-600">{formErrors.email}</p>}
        </div>

        {error && <FormError>{error}</FormError>}

        <Button type="submit" disabled={isSubmitting} className="w-full">
          {isSubmitting ? t('common.envoiCours') : t('forgotPassword.envoyerInstructions')}
        </Button>
        <AuthLink href="/login">{t('common.retourConnexion')}</AuthLink>
      </form>
    </AuthShell>
  );
}
