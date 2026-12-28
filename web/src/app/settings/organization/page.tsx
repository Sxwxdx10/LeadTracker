'use client';

import React, { useEffect, useState } from 'react';
import { Building2 } from 'lucide-react';
import { Page } from '@/components/layout/Page';
import { SettingsNav } from '@/components/layout/SettingsNav';
import { Button, buttonVariants } from '@/components/ui/button';
import { Facts } from '@/components/ui/facts';
import { Field, NativeSelect } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { DeleteAccountSection } from '@/components/users/DeleteAccountSection';
import { useAuth } from '@/contexts/AuthContext';
import { useOrganization } from '@/hooks/useOrganization';
import { useToast } from '@/hooks/useToast';
import { t } from '@/lib/i18nScreens';
import { timeZoneChoices } from '@/lib/timeZones';
import { cn } from '@/lib/utils';
import type { Organization } from '@/types/organization';

const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const LOGO_TYPES = ['image/png', 'image/jpeg'];

/** The API answers with the address in one of two shapes */
const startValues = (organization: Organization) => ({
  name: organization.name || '',
  description: organization.description || '',
  contactEmail: organization.contactEmail || '',
  contactPhone: organization.contactPhone || '',
  website: organization.website || '',
  timeZone: organization.timeZone || 'UTC',
  street: organization.address?.street || organization.addressStreet || '',
  city: organization.address?.city || organization.addressCity || '',
  state: organization.address?.state || organization.addressState || '',
});

type Values = ReturnType<typeof startValues>;

const messageOf = (error: unknown, fallback: string) => (error instanceof Error && error.message) || fallback;

function Logo({ url }: { url?: string | undefined }) {
  return url
    ? <img src={url} alt={t('organization.logo')} className="h-14 w-14 rounded-lg border border-gray-200 object-cover" />
    : <span className="flex h-14 w-14 items-center justify-center rounded-lg bg-brand-100 text-brand-800"><Building2 className="h-6 w-6" aria-hidden="true" /></span>;
}

export default function OrganizationSettingsPage() {
  const toast = useToast();
  const { user } = useAuth();
  const { organization, error, isUpdating, fetchOrganization, updateOrganization, uploadLogo } = useOrganization();
  /** What is being typed, or nothing when the page is only read */
  const [draft, setDraft] = useState<Values | null>(null);
  const isAdmin = user?.roles?.some((role) => role.toLowerCase() === 'admin') ?? false;

  useEffect(() => {
    void fetchOrganization();
  }, [fetchOrganization]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft) return;
    const { street, city, state, ...values } = draft;
    try {
      await updateOrganization({
        ...values,
        address: {
          street, city, state,
          postalCode: organization?.address?.postalCode || organization?.addressPostalCode || '',
          country: organization?.address?.country || organization?.addressCountry || '',
        },
      });
      setDraft(null);
      toast.success(t('organization.parametresSauvegardesSucces'));
    } catch (failure) {
      toast.error(messageOf(failure, t('organization.erreurLorsSauvegarde')));
    }
  };

  const changeLogo = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ''; // So the same file can be chosen again
    if (!file) return;
    if (file.size > MAX_LOGO_BYTES) {
      toast.error(t('organization.fichierTropVolumineuxMax2mb'));
      return;
    }
    if (!LOGO_TYPES.includes(file.type)) {
      toast.error(t('organization.formatNonSupporteUtilisezPng'));
      return;
    }
    try {
      await uploadLogo(file);
      toast.success(t('organization.logoMisJourSucces'));
      await fetchOrganization();
    } catch (failure) {
      toast.error(messageOf(failure, t('organization.erreurLorsTelechargementLogo')));
    }
  };

  const text = (name: Exclude<keyof Values, 'timeZone' | 'description'>, label: string, props: React.ComponentProps<typeof Input> = {}, className = '') => (
    <Field id={name} label={label} className={className}>
      <Input id={name} value={draft?.[name] ?? ''} onChange={(event) => setDraft((current) => current && { ...current, [name]: event.target.value })} {...props} />
    </Field>
  );

  const values = organization && startValues(organization);

  return (
    <>
      <SettingsNav />
      <Page
        title={t('common.parametresOrganisation')}
        actions={isAdmin && values && !draft && <Button type="button" variant="outline" onClick={() => setDraft(values)}>{t('common.edit')}</Button>}
      >
        {!organization && (error ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {error}
            <Button type="button" size="sm" variant="outline" onClick={() => void fetchOrganization()}>{t('app.reessayer')}</Button>
          </div>
        ) : <Skeleton className="h-64 w-full" />)}

        {organization && values && (
          <div className="space-y-6">
            <div className="rounded-lg border border-gray-200 bg-white p-4 sm:p-6">
              <div className="mb-6 flex flex-wrap items-center gap-4">
                <Logo url={organization.logoUrl} />
                {draft ? (
                  <label className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'cursor-pointer focus-within:ring-2 focus-within:ring-ring')}>
                    {t('organization.changerLogo')}
                    <input type="file" accept={LOGO_TYPES.join(',')} onChange={(event) => void changeLogo(event)} className="sr-only" />
                  </label>
                ) : (
                  <div className="min-w-0">
                    <h2 className="break-words text-lg font-semibold text-gray-900">{values.name}</h2>
                    {values.description && <p className="break-words text-sm text-gray-600">{values.description}</p>}
                  </div>
                )}
              </div>

              {draft ? (
                <form onSubmit={(event) => void save(event)} className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    {text('name', t('common.nomOrganisation'), { required: true }, 'sm:col-span-2')}
                    <Field id="description" label={t('common.description')} className="sm:col-span-2">
                      <Textarea id="description" rows={2} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} />
                    </Field>
                    <Field id="organizationTimeZone" label={t('organization.fuseauHoraire')} className="sm:col-span-2">
                      <NativeSelect id="organizationTimeZone" value={draft.timeZone} onChange={(event) => setDraft({ ...draft, timeZone: event.target.value })}>
                        {timeZoneChoices(draft.timeZone).map((timeZone) => <option key={timeZone} value={timeZone}>{timeZone.replaceAll('_', ' ')}</option>)}
                      </NativeSelect>
                      <p className="mt-1 text-xs text-gray-600">{t('organization.resumeJourPart7H')}</p>
                    </Field>
                    {text('contactEmail', t('organization.emailContact'), { type: 'email' })}
                    {text('contactPhone', t('common.telephone'), { type: 'tel' })}
                    {text('website', t('common.siteWeb'), { type: 'url', placeholder: 'https://' }, 'sm:col-span-2')}
                    {text('street', t('organization.rue'), {}, 'sm:col-span-2')}
                    {text('city', t('organization.ville'))}
                    {text('state', t('organization.provinceEtat'))}
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="ghost" onClick={() => setDraft(null)}>{t('common.cancel')}</Button>
                    <Button type="submit" loading={isUpdating}>{t('common.save')}</Button>
                  </div>
                </form>
              ) : (
                <Facts
                  facts={[
                    [t('login.identifiantOrganisation2'), organization.domain],
                    [t('organization.fuseauHoraire'), values.timeZone.replaceAll('_', ' ')],
                    [t('organization.emailContact'), values.contactEmail],
                    [t('common.telephone'), values.contactPhone],
                    [t('common.siteWeb'), values.website && (
                      <a href={values.website} target="_blank" rel="noopener noreferrer" className="text-brand-800 underline-offset-4 hover:underline">{values.website}</a>
                    )],
                    [t('organization.adresse'), [values.street, values.city, values.state].filter(Boolean).join(', ')],
                  ]}
                />
              )}
            </div>
            {isAdmin && !draft && <DeleteAccountSection target="organization" organizationName={organization.name} />}
          </div>
        )}
      </Page>
    </>
  );
}
