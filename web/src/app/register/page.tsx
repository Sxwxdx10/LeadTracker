'use client';

import { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { CheckCircleIcon } from '@heroicons/react/24/solid';
import { useAuth } from '@/contexts/AuthContext';
import { InvitationValidationResponse } from '@/types/auth';
import { authApi } from '@/lib/auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/auth/PasswordInput';
import Loading from '@/components/ui/loading';
import ProtectedRoute from '@/components/auth/ProtectedRoute';
import { browserTimeZone } from '@/lib/timeZones';
import { missingPasswordRules, passwordRules } from '@/lib/password';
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
    <ProtectedRoute requireAuth={false}>
      <div className="min-h-screen flex items-center justify-center bg-gray-50 py-12 px-4 sm:px-6 lg:px-8">
        <div className="max-w-md w-full space-y-8">
          <div>
            <h2 className="mt-6 text-center text-3xl font-extrabold text-gray-900">
              {isInvitationMode ? t('register.accepterInvitation') : t('common.creerNouveauCompte')}
            </h2>
            <p className="mt-2 text-center text-sm text-gray-600">
              {isInvitationMode ? (
                <>
                  {t('register.avezEteInviteRejoindre')} <strong>{invitationData?.organization.name}</strong>
                </>
              ) : (
                <>
                  {t('login.ou')}{' '}
                  <Link
                    href="/login"
                    className="font-medium text-brand-600 hover:text-brand-500"
                  >
                    {t('register.connectezCompteExistant')}
                  </Link>
                </>
              )}
            </p>
            
            {isInvitationMode && (
              <div className="mt-4 bg-brand-50 border border-brand-200 rounded-md p-3">
                <div className="flex">
                  <div className="flex-shrink-0">
                    <span className="text-brand-400">ℹ️</span>
                  </div>
                  <div className="ml-3">
                    <p className="text-sm text-brand-700">
                      <strong>{t('register.invitationRecue')}</strong> {t('register.completezInscriptionRejoindreOrganisation')}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
          
          {invitationError && (
            <div className="bg-red-50 border border-red-200 rounded-md p-4">
              <p className="text-sm text-red-600">{invitationError}</p>
              <p className="text-sm text-red-600 mt-2">
                <Link href="/register" className="underline">
                  {t('common.creerNouveauCompte')}
                </Link>
              </p>
            </div>
          )}
          
          {!invitationError && (
            <form className="mt-8 space-y-6" onSubmit={handleSubmit}>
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
                  <ul id="password-rules" className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
                    {passwordRules(formData.password).map(({ label, isMet }) => (
                      <li key={label} className={`flex items-center gap-1 ${isMet ? 'text-green-700' : 'text-gray-600'}`}>
                        <CheckCircleIcon className={`h-4 w-4 flex-shrink-0 ${isMet ? '' : 'text-gray-300'}`} aria-hidden="true" />
                        {label}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {(error || passwordError) && (
                <div className="bg-red-50 border border-red-200 rounded-md p-4">
                  <div className="flex">
                    <div className="flex-shrink-0">
                      <span className="text-red-400">⚠️</span>
                    </div>
                    <div className="ml-3">
                      <p className="text-sm text-red-600 font-medium">{error || passwordError}</p>
                    </div>
                  </div>
                </div>
              )}

              <div>
                <Button
                  type="submit"
                  loading={isSubmitting}
                  loadingText={isInvitationMode ? t('register.finalisationInscription') : t('register.creationCompte')}
                  disabled={isSubmitting}
                  className="w-full"
                >
                  {isInvitationMode ? t('register.finaliserInscription') : t('register.creerCompte')}
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </ProtectedRoute>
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
