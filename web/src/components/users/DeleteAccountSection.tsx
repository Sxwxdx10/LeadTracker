'use client';

import React from 'react';
import { isAxiosError } from 'axios';
import { AlertTriangle, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { organizationApi } from '@/lib/organization-api';
import { usersApi } from '@/lib/users-api';
import { authApi } from '@/lib/auth';
import { cn } from '@/lib/utils';
import { t } from '@/lib/i18nScreens';

interface DeleteAccountSectionProps {
  /** Son propre compte, ou l'organisation avec toutes ses données */
  target: 'account' | 'organization';
  organizationName?: string | undefined;
}

/**
 * Suppression définitive, derrière un premier bouton discret et confirmée par le mot de passe. La dernière personne d'une organisation la supprime
 * avec son compte : l'API le signale, et une deuxième confirmation est demandée.
 */
export function DeleteAccountSection({ target, organizationName = '' }: DeleteAccountSectionProps) {
  const [isShown, setIsShown] = React.useState(false);
  const sectionId = React.useId();
  const [isOpen, setIsOpen] = React.useState(false);
  const [password, setPassword] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, setIsPending] = React.useState(false);
  const [takesOrganization, setTakesOrganization] = React.useState(false);
  const [isDone, setIsDone] = React.useState(false);

  const deletesOrganization = target === 'organization' || takesOrganization;
  const title = target === 'organization' ? t('deletion.organizationTitle') : t('deletion.accountTitle');

  const close = () => {
    if (isDone) {
      window.location.href = '/login'; // Le rechargement complet vide aussi le cache
      return;
    }
    setIsOpen(false);
    setPassword('');
    setError(null);
    setTakesOrganization(false);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setIsPending(true);
    try {
      if (target === 'organization') {
        await organizationApi.deleteOrganization(password);
      } else {
        await usersApi.deleteCurrentUser(password, takesOrganization);
      }
      authApi.endDeletedSession();
      setIsDone(true);
    } catch (err) {
      const code = isAxiosError(err) ? err.response?.data?.code : undefined;
      if (code === 'deletesOrganization') {
        setTakesOrganization(true);
        setPassword(''); // Un double-clic ne doit pas valoir la deuxième confirmation
      } else if (code === 'wrongPassword') {
        setError(t('deletion.wrongPassword'));
      } else if (code === 'lockedOut') {
        setError(t('deletion.lockedOut'));
      } else if (code === 'hasNoAdmin') {
        setError(t('deletion.hasNoAdmin'));
      } else if (code === 'needsAnotherAdmin') {
        setError(t('deletion.needsAnotherAdmin'));
      } else {
        setError(t('deletion.failure'));
      }
    } finally {
      setIsPending(false);
    }
  };

  return (
    <div>
      <Button
        variant="ghost"
        size="sm"
        className="text-gray-500"
        aria-expanded={isShown}
        aria-controls={sectionId}
        onClick={() => setIsShown(!isShown)}
      >
        {target === 'organization' ? t('deletion.organizationOptions') : t('deletion.accountOptions')}
        <ChevronDown className={cn('ml-1 h-4 w-4 transition-transform', isShown && 'rotate-180')} aria-hidden="true" />
      </Button>

      <section id={sectionId} hidden={!isShown} className="mt-2 rounded-lg border border-gray-200 bg-white p-6">
        <h3 className="text-lg font-medium text-gray-900">{title}</h3>
        <p className="mt-1 text-sm text-gray-600">
          {target === 'organization' ? t('deletion.organizationSummary') : t('deletion.accountSummary')}
        </p>
        <Button variant="destructive" className="mt-4" onClick={() => setIsOpen(true)}>
          {title}
        </Button>
      </section>

      <Modal isOpen={isOpen} onClose={close} closable={!isPending} title={title}>
        {isDone ? (
          <div className="space-y-4 text-sm text-gray-700">
            <p role="status">{deletesOrganization ? t('deletion.organizationDone') : t('deletion.accountDone')}</p>
            <div className="flex justify-end">
              <Button autoFocus onClick={close}>{t('common.close')}</Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 text-sm text-gray-700">
            {error && (
              <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-red-700">
                {error}
              </p>
            )}
            {deletesOrganization ? (
              <p role="alert" className="flex items-start gap-2 rounded-md border border-yellow-200 bg-yellow-50 p-3 text-yellow-800">
                <AlertTriangle className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
                <span>
                  {takesOrganization && `${t('deletion.lastPerson')} `}
                  {t('deletion.organizationWarning', { name: organizationName })}
                </span>
              </p>
            ) : (
              <ul className="list-disc space-y-1 pl-5">
                <li>{t('deletion.accountRemoved')}</li>
                <li>{t('deletion.accountKept')}</li>
                <li>{t('deletion.accountHandedOver')}</li>
              </ul>
            )}
            <p>{t('deletion.irreversible')}</p>
            <Input
              label={t('deletion.password')}
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              disabled={isPending}
            />
            <div className="flex justify-end gap-3">
              <Button type="button" variant="outline" onClick={close} disabled={isPending}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" variant="destructive" loading={isPending} disabled={!password}>
                {deletesOrganization ? t('deletion.confirmOrganization') : t('deletion.confirmAccount')}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
