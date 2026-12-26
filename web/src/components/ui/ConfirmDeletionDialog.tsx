'use client';

import React from 'react';
import { isAxiosError } from 'axios';
import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { t } from '@/lib/i18nScreens';

export interface ConfirmDeletionTexts {
  loading: string;
  loadError: string;
  /** Quand rien d'autre n'est touché */
  question: string;
  warning: string;
  listLabel: string;
  lastConfirmation: string;
  changed: string;
  failure: string;
}

interface ConfirmDeletionDialogProps<T> {
  title: string;
  texts: ConfirmDeletionTexts;
  /** Tout ce que la suppression touche aussi, ou null pendant le chargement */
  items: T[] | null;
  setItems: (items: T[]) => void;
  loadItems: () => Promise<T[]>;
  renderItem: (item: T) => React.ReactNode;
  /** Supprime, avec ce que l'utilisateur a confirmé. L'API répond 409 si la liste a changé. */
  onDelete: (confirmed: T[]) => Promise<void>;
  /** La nouvelle liste dans la réponse 409 */
  changedItems: (data: unknown) => T[] | undefined;
  onClose: () => void;
}

/**
 * Confirme une suppression. Si elle touche d'autres éléments, ils sont tous affichés et l'utilisateur confirme deux fois.
 */
export function ConfirmDeletionDialog<T extends { id: string }>({
  title,
  texts,
  items,
  setItems,
  loadItems,
  renderItem,
  onDelete,
  changedItems,
  onClose,
}: ConfirmDeletionDialogProps<T>) {
  const [confirmedOnce, setConfirmedOnce] = React.useState(false);
  const [isPending, setIsPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setError(null);
    try {
      setItems(await loadItems());
    } catch {
      setError(texts.loadError);
    }
  }, [loadItems, setItems, texts.loadError]);

  React.useEffect(() => {
    void load();
  }, []);

  const handleDelete = async (shownItems: T[]) => {
    setError(null);
    setIsPending(true);
    try {
      await onDelete(shownItems);
    } catch (err) {
      const newItems = isAxiosError(err) && err.response?.status === 409 ? changedItems(err.response.data) : undefined;
      if (newItems) {
        setItems(newItems);
        setConfirmedOnce(false);
        setError(texts.changed);
      } else {
        setError(texts.failure);
      }
      setIsPending(false);
    }
  };

  const hasItems = items !== null && items.length > 0;

  return (
    <Modal isOpen onClose={onClose} closable={!isPending} title={title} size="lg">
      <div className="space-y-4 text-sm text-gray-700">
        {error && (
          <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-red-700">
            {error}
          </p>
        )}

        {items === null && !error && <p>{texts.loading}</p>}

        {items !== null && !hasItems && <p>{texts.question}</p>}

        {hasItems && !confirmedOnce && (
          <>
            <p className="flex items-start gap-2 rounded-md border border-yellow-200 bg-yellow-50 p-3 text-yellow-800">
              <AlertTriangle className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
              <span>{texts.warning}</span>
            </p>
            <ul
              aria-label={texts.listLabel}
              className="max-h-60 divide-y divide-gray-100 overflow-y-auto rounded-md border border-gray-200"
            >
              {items.map((item) => (
                <li key={item.id} className="p-3">
                  {renderItem(item)}
                </li>
              ))}
            </ul>
          </>
        )}

        {confirmedOnce && <p>{texts.lastConfirmation}</p>}

        <div className="flex justify-end gap-3">
          <Button variant="outline" onClick={onClose} disabled={isPending}>
            {t('common.cancel')}
          </Button>
          {items === null && error && <Button onClick={load}>{t('app.reessayer')}</Button>}
          {hasItems && !confirmedOnce && (
            <Button key="first" variant="destructive" onClick={() => setConfirmedOnce(true)}>
              {t('ui.continuer')}
            </Button>
          )}
          {items !== null && (!hasItems || confirmedOnce) && (
            <Button key="last" variant="destructive" onClick={() => handleDelete(items)} loading={isPending}>
              {t('ui.supprimerDefinitivement')}
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}
