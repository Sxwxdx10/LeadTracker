'use client';

import { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AuthLink, AuthShell, FormError } from '@/components/auth/AuthShell';
import { useAuth } from '@/contexts/AuthContext';
import { InvitationValidationResponse } from '@/types/auth';
import { authApi } from '@/lib/auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PasswordRules } from '@/components/auth/PasswordRules';
import { PasswordInput } from '@/components/auth/PasswordInput';
import Loading from '@/components/ui/loading';
import { browserTimeZone } from '@/lib/timeZones';
import { missingPasswordRules } from '@/lib/password';
import { t } from '@/lib/i18nScreens';

function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { register, registerWithInvitation, isAuthenticated, isLoading, error, clearError } = useAuth();

  // An error from another page, or written in the language used before
  useEffect(() => clearError(), []);
  
  const [invitationToken, setInvitationToken] = useState<string | null>(null);
  const [invitationData, setInvitationData] = useState<InvitationValidationResponse['invitation'] | null>(null);
  const [isValidatingInvitation, setIsValidatingInvitation] = useState(false);
  const [invitationError, setInvitationError] = useState<string | null>(null);
  
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    password: '',
    organizationName: '',
  });
  
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [passwordError, setPasswordError] = useState('');

  // Détecter le token d'invitation dans l'URL
  useEffect(() => {
    const token = searchParams.get('token');
    if (token) {
      setInvitationToken(token);
      validateInvitationToken(token);
    }
  }, [searchParams]);

  // Valider le token d'invitation
  const validateInvitationToken = async (token: string) => {
    setIsValidatingInvitation(true);
    setInvitationError(null);
    try {
      const response = await authApi.validateInvitationToken(token);
      if (response.valid && response.invitation) {
        setInvitationData(response.invitation);
        // Pré-remplir les champs avec les données de l'invitation
        setFormData(prev => ({
          ...prev,
          firstName: response.invitation!.firstName,
          lastName: response.invitation!.lastName,
          email: response.invitation!.email,
          organizationName: response.invitation!.organization.name,
        }));
      } else {
        setInvitationError(response.message || t('register.lienInvitationInvalideOuExpire'));
      }
    } catch (error: any) {
      setInvitationError(t('register.erreurLorsValidationInvitationVeuillez'));
      console.error('Error validating invitation:', error);
    } finally {
      setIsValidatingInvitation(false);
    }
  };

  // Rediriger si déjà connecté
  useEffect(() => {
    if (isAuthenticated && !isLoading) {
      router.push('/leads');
    }
  }, [isAuthenticated, isLoading, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    clearError();
    setPasswordError('');

    const missing = missingPasswordRules(formData.password);
    if (missing.length > 0) {
      setPasswordError(t('resetPassword.motPasseTropFaible', { strengthErrors: missing.join(', ') }));
      setIsSubmitting(false);
      return;
    }

    try {
      if (invitationToken && invitationData) {
        // Inscription via invitation
        await registerWithInvitation({ invitationToken, password: formData.password, confirmPassword: formData.password });
      } else {
        // Inscription normale (création d'organisation). Le mot de passe se relit : il n'est pas demandé deux fois.
        await register({ ...formData, confirmPassword: formData.password, timeZone: browserTimeZone() });
      }
      router.push('/leads');
    } catch (error: any) {
      // L'erreur est gérée par le contexte d'authentification
      // Mais on peut aussi logger ici pour le débogage
      console.error('Registration error in form:', error);
      // Le message d'erreur sera affiché via le contexte (variable `error`)
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    
    // Si c'est une invitation, ne pas permettre la modification des champs pré-remplis
    if (invitationData && name !== 'password') {
      return;
    }
    
    setFormData(prev => ({
      ...prev,
      [name]: value,
    }));
    
    // Effacer l'erreur de mot de passe quand l'utilisateur tape
    if (name === 'password') {
      setPasswordError('');
    }
  };

  if (isLoading || isValidatingInvitation) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loading />
      </div>
    );
  }

  const isInvitationMode = !!(invitationToken && invitationData);

  return (
    <AuthShell
      signedInTo="/leads"
      title={isInvitationMode ? t('register.accepterInvitation') : t('common.creerNouveauCompte')}
      subtitle={isInvitationMode
        ? <>{t('register.avezEteInviteRejoindre')} <strong>{invitationData?.organization.name}</strong></>
        : <>{t('login.ou')} <AuthLink href="/login">{t('register.connectezCompteExistant')}</AuthLink></>}
    >
      {invitationError ? (
        <div className="space-y-4">
          <FormError>{invitationError}</FormError>
          <AuthLink href="/register">{t('common.creerNouveauCompte')}</AuthLink>
        </div>
      ) : (
        <form className="space-y-6" onSubmit={handleSubmit}>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="firstName" className="block text-sm font-medium text-gray-700">
                  {t('common.prenom2')}
                </label>
                <Input
                  id="firstName"
                  name="firstName"
                  type="text"
                  autoComplete="given-name"
                  required
                  value={formData.firstName}
                  onChange={handleChange}
                  disabled={isInvitationMode}
                  className="mt-1"
                  placeholder={t('common.jean')}
                />
              </div>
              
              <div>
                <label htmlFor="lastName" className="block text-sm font-medium text-gray-700">
                  {t('common.nom')}
                </label>
                <Input
                  id="lastName"
                  name="lastName"
                  type="text"
                  autoComplete="family-name"
                  required
                  value={formData.lastName}
                  onChange={handleChange}
                  disabled={isInvitationMode}
                  className="mt-1"
                  placeholder={t('common.dupont')}
                />
              </div>
            </div>
            
            {!isInvitationMode && (
              <div>
                <label htmlFor="organizationName" className="block text-sm font-medium text-gray-700">
                  {t('register.nomEntreprise')}
                </label>
                <Input
                  id="organizationName"
                  name="organizationName"
                  type="text"
                  autoComplete="organization"
                  required
                  value={formData.organizationName}
                  onChange={handleChange}
                  className="mt-1"
                  placeholder={t('register.exempleEntreprise')}
                />
              </div>
            )}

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
                disabled={isInvitationMode}
                className="mt-1"
                placeholder={t('register.jeanDupontEmailCom')}
              />
            </div>
            
            <div>
              <label htmlFor="password" className="block text-sm font-medium text-gray-700">
                {t('login.libelleMotPasse')}
              </label>
              <PasswordInput
                id="password"
                name="password"
                autoComplete="new-password"
                required
                value={formData.password}
                onChange={handleChange}
                aria-describedby="password-rules"
              />
              <PasswordRules id="password-rules" password={formData.password} />
            </div>
          </div>

          {(error || passwordError) && <FormError>{error || passwordError}</FormError>}

          <Button
            type="submit"
            loading={isSubmitting}
            loadingText={isInvitationMode ? t('register.finalisationInscription') : t('register.creationCompte')}
            disabled={isSubmitting}
            className="w-full"
          >
            {isInvitationMode ? t('register.finaliserInscription') : t('register.creerCompte')}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center">
        <Loading />
      </div>
    }>
      <RegisterForm />
    </Suspense>
  );
}
