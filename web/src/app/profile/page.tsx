'use client';

import React, { useState } from 'react';
import ProtectedRoute from '@/components/auth/ProtectedRoute';
import { Page } from '@/components/layout/Page';
import { LanguageSelector } from '@/components/LanguageSelector';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { DeleteAccountSection } from '@/components/users/DeleteAccountSection';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/useToast';
import { authApi } from '@/lib/auth';
import { t } from '@/lib/i18nScreens';
import { usersApi } from '@/lib/users-api';
import type { UserInfo } from '@/types/auth';

const startValues = (user: UserInfo) => ({
  firstName: user.firstName || '',
  lastName: user.lastName || '',
  email: user.email || '',
  jobTitle: user.jobTitle || '',
});

type Values = ReturnType<typeof startValues>;

function ProfileForm({ user }: { user: UserInfo }) {
  const toast = useToast();
  const { updateUser } = useAuth();
  const [values, setValues] = useState(() => startValues(user));
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const saved = startValues(user);
  const isChanged = (Object.keys(saved) as (keyof Values)[]).some((name) => values[name].trim() !== saved[name]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsSaving(true);
    setError('');
    try {
      const updated = await usersApi.updateCurrentUser({
        firstName: values.firstName.trim(),
        lastName: values.lastName.trim(),
        email: values.email.trim(),
        jobTitle: values.jobTitle.trim(),
      });
      updateUser(updated);
      setValues(startValues(updated));
      toast.success(t('profile.profilMisJour'));
    } catch (failure) {
      setError((failure as { response?: { data?: { message?: string } } }).response?.data?.message || t('profile.erreurLorsMiseJourProfil'));
    } finally {
      setIsSaving(false);
    }
  };

  const text = (name: keyof Values, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <Field id={name} label={label}>
      <Input id={name} name={name} value={values[name]} disabled={isSaving} onChange={(event) => setValues({ ...values, [name]: event.target.value })} {...props} />
    </Field>
  );

  return (
    <form onSubmit={(event) => void save(event)} className="rounded-lg border border-gray-200 bg-white p-4 sm:p-6">
      <div className="grid gap-4 sm:grid-cols-2">
        {text('firstName', t('common.prenom2'), { required: true, autoComplete: 'given-name' })}
        {text('lastName', t('common.nom'), { required: true, autoComplete: 'family-name' })}
        {text('email', t('common.email2'), { required: true, type: 'email', autoComplete: 'email' })}
        {text('jobTitle', t('common.poste'), { autoComplete: 'organization-title' })}
      </div>
      {error && <p role="alert" className="mt-4 text-sm text-red-600">{error}</p>}
      <div className="mt-6 flex justify-end">
        <Button type="submit" loading={isSaving} disabled={!isChanged}>{t('common.save')}</Button>
      </div>
    </form>
  );
}

/** The password changes with the link of an email, as when it is forgotten. */
function PasswordRow({ email, organizationDomain }: { email: string; organizationDomain?: string | undefined }) {
  const toast = useToast();
  const [isSending, setIsSending] = useState(false);
  const [isSent, setIsSent] = useState(false);

  const send = async () => {
    setIsSending(true);
    try {
      await authApi.requestPasswordReset({ email, ...(organizationDomain && { organizationDomain }) });
      setIsSent(true);
    } catch {
      toast.error(t('profile.lienNonEnvoye'));
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-6">
      <span className="text-sm font-medium text-gray-900">{t('login.libelleMotPasse')}</span>
      {isSent
        ? <p role="status" className="text-sm text-brand-800">{t('profile.lienEnvoye', { email })}</p>
        : <Button type="button" size="sm" variant="outline" loading={isSending} onClick={() => void send()}>{t('profile.recevoirLien')}</Button>}
    </div>
  );
}

function Profile() {
  const { user, organization } = useAuth();
  if (!user) return null;

  return (
    <Page title={t('profile.monProfil')} subtitle={organization?.name}>
      <div className="space-y-6">
        <ProfileForm user={user} />
        <div className="divide-y divide-gray-100 rounded-lg border border-gray-200 bg-white">
          <PasswordRow email={user.email} organizationDomain={organization?.domain} />
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-6">
            <span className="text-sm font-medium text-gray-900">{t('profile.langue')}</span>
            <LanguageSelector showFlag={false} />
          </div>
        </div>
        <DeleteAccountSection target="account" organizationName={organization?.name} />
      </div>
    </Page>
  );
}

export default function ProfilePage() {
  return <ProtectedRoute><Profile /></ProtectedRoute>;
}
