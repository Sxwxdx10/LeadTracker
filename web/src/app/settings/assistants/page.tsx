'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, Trash2 } from 'lucide-react';
import ProtectedRoute from '@/components/auth/ProtectedRoute';
import { Button } from '@/components/ui/button';
import { ConfirmationModal } from '@/components/ui/confirmation-modal';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/useToast';
import { accessKeysApi, assistantAddress, type AccessKey, type CreatedAccessKey } from '@/lib/accessKeysApi';
import { t } from '@/lib/i18nScreens';
import { formatDateTime } from '@/lib/utils';

function CopyableText({ label, text }: { label: string; text: string }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      toast.error(t('common.error'), t('assistants.copieImpossible'));
    }
  };

  return (
    <div>
      <p className="mb-1 text-sm font-medium text-gray-900">{label}</p>
      <div className="flex items-start gap-2">
        <code className="min-w-0 flex-1 break-all rounded-md border border-gray-200 bg-gray-50 p-3 text-xs text-gray-900">{text}</code>
        <Button type="button" variant="outline" size="sm" aria-label={t('assistants.copier', { label })} onClick={() => void copy()}>
          {copied ? <Check className="h-4 w-4 text-green-700" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
          <span className="ml-2" aria-live="polite">{copied ? t('assistants.copie') : t('assistants.copierBouton')}</span>
        </Button>
      </div>
    </div>
  );
}

function Connection({ created }: { created: CreatedAccessKey }) {
  const address = assistantAddress();
  const header = `Authorization: Bearer ${created.key}`;
  return (
    <section className="space-y-4 rounded-lg border border-brand-200 bg-white p-6" aria-labelledby="connection-title">
      <div>
        <h2 id="connection-title" className="text-lg font-semibold text-gray-900">{t('assistants.connecter', { name: created.name })}</h2>
        <p className="text-sm text-gray-700">{t('assistants.cleAfficheeUneFois')}</p>
      </div>
      <CopyableText
        label={t('assistants.commandeClaudeCode')}
        text={`claude mcp add --transport http --scope user relansly ${address} --header "${header}"`}
      />
      <p className="text-sm text-gray-700">{t('assistants.autreAssistant')}</p>
      <CopyableText label={t('assistants.adresse')} text={address} />
      <CopyableText label={t('assistants.entete')} text={header} />
      <p className="text-sm text-gray-700">{t('assistants.essayez')}</p>
    </section>
  );
}

export default function AssistantsPage() {
  const toast = useToast();
  const [keys, setKeys] = useState<AccessKey[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<CreatedAccessKey | null>(null);
  const [toDelete, setToDelete] = useState<AccessKey | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    accessKeysApi.getMine().then(setKeys, () => setFailed(true));
  }, []);

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    setCreating(true);
    try {
      const key = await accessKeysApi.create(name.trim() || t('assistants.nomParDefaut'));
      setCreated(key);
      setKeys((known) => [key, ...(known ?? [])]);
      setName('');
    } catch {
      toast.error(t('common.error'), t('assistants.creationImpossible'));
    } finally {
      setCreating(false);
    }
  };

  const remove = async (key: AccessKey) => {
    setDeleting(true);
    try {
      await accessKeysApi.delete(key.id);
      setKeys((known) => (known ?? []).filter((other) => other.id !== key.id));
      setCreated((shown) => (shown?.id === key.id ? null : shown));
      setToDelete(null);
      toast.success(t('assistants.accesRetire'), t('assistants.neSeConnectePlus', { name: key.name }));
    } catch {
      toast.error(t('common.error'), t('assistants.retraitImpossible'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <ProtectedRoute>
      <div className="min-h-screen bg-gray-50 p-6">
        <div className="mx-auto max-w-3xl space-y-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">{t('assistants.titre')}</h1>
            <p className="mt-1 text-sm text-gray-700">{t('assistants.intro')}</p>
            <p className="mt-1 text-sm text-gray-700">{t('assistants.limites')}</p>
          </div>

          <form onSubmit={(event) => void create(event)} className="flex flex-wrap items-end gap-2">
            <label className="min-w-0 flex-1 text-sm font-medium text-gray-900">
              {t('assistants.nomAssistant')}
              <Input className="mt-1" value={name} maxLength={100} onChange={(event) => setName(event.target.value)} placeholder={t('assistants.nomParDefaut')} />
            </label>
            <Button type="submit" disabled={creating}>{t('assistants.creerCle')}</Button>
          </form>

          {created && <Connection key={created.id} created={created} />}

          <section aria-labelledby="keys-title">
            <h2 id="keys-title" className="mb-2 text-lg font-semibold text-gray-900">{t('assistants.connectes')}</h2>
            {failed && <p role="alert" className="text-sm text-red-700">{t('assistants.chargementImpossible')}</p>}
            {!failed && keys === null && <p className="text-sm text-gray-600">{t('common.loading')}</p>}
            {keys?.length === 0 && <p className="text-sm text-gray-600">{t('assistants.aucun')}</p>}
            <ul className="space-y-2">
              {keys?.map((key) => (
                <li key={key.id} className="flex items-center gap-3 rounded-md border border-gray-200 bg-white p-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-gray-900">{key.name}</p>
                    <p className="text-xs text-gray-600">
                      {t('assistants.cleSeTerminePar', { hint: key.hint })}
                      {' · '}
                      {key.lastUsedAt ? t('assistants.derniereUtilisation', { date: formatDateTime(key.lastUsedAt) }) : t('assistants.jamaisUtilisee')}
                    </p>
                  </div>
                  <Button type="button" variant="ghost" size="sm" aria-label={t('assistants.retirer', { name: key.name })} title={t('common.delete')} onClick={() => setToDelete(key)}>
                    <Trash2 className="h-4 w-4 text-red-600" aria-hidden="true" />
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
      {toDelete && (
        <ConfirmationModal
          isOpen
          onClose={() => setToDelete(null)}
          onConfirm={() => void remove(toDelete)}
          title={t('assistants.retirerTitre')}
          message={t('assistants.retirerQuestion', { name: toDelete.name })}
          confirmText={t('assistants.retirerBouton')}
          variant="destructive"
          isLoading={deleting}
        />
      )}
    </ProtectedRoute>
  );
}
