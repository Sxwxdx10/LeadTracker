'use client';

import { CameraIcon, DocumentTextIcon, EnvelopeIcon, MicrophoneIcon, TableCellsIcon, UserPlusIcon } from '@heroicons/react/24/outline';
import type { LeadSource } from './CreateLeadModal';
import { t } from '@/lib/i18nScreens';

const CHOICES: { source: LeadSource; Icon: typeof CameraIcon; readonly title: string; readonly help: string }[] = [
  { source: 'csv', Icon: DocumentTextIcon, get title() { return t('leads.importerListe'); }, get help() { return t('leads.importerListeAide'); } },
  { source: 'manual', Icon: UserPlusIcon, get title() { return t('leads.ajouterMain'); }, get help() { return t('leads.ajouterMainAide'); } },
  { source: 'screenshot', Icon: CameraIcon, get title() { return t('leads.depuisPhoto'); }, get help() { return t('leads.depuisPhotoAide'); } },
  { source: 'email', Icon: EnvelopeIcon, get title() { return t('leads.depuisCourriel'); }, get help() { return t('leads.depuisCourrielAide'); } },
  { source: 'voice', Icon: MicrophoneIcon, get title() { return t('leads.depuisNoteVocale'); }, get help() { return t('leads.depuisNoteVocaleAide'); } },
  { source: 'sheets', Icon: TableCellsIcon, get title() { return t('leads.depuisGoogleSheets'); }, get help() { return t('leads.depuisGoogleSheetsAide'); } },
];

/** What a new account sees instead of empty numbers: every way to bring its first leads in. */
export function FirstLeads({ onChoose }: { onChoose: (source: LeadSource) => void }) {
  return (
    <section aria-labelledby="first-leads" className="rounded-lg border border-gold-300 bg-gold-50 p-4 sm:p-6">
      <h2 id="first-leads" className="text-xl font-semibold text-gray-900">{t('leads.ajoutezPremiersLeads')}</h2>
      <p className="mt-1 text-sm text-gray-600">{t('leads.ajoutezPremiersLeadsAide')}</p>
      <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {CHOICES.map(({ source, Icon, title, help }) => (
          <li key={source}>
            <button
              type="button"
              onClick={() => onChoose(source)}
              className="flex h-full w-full items-start gap-3 rounded-lg border border-gray-200 bg-white p-4 text-left transition-colors hover:border-brand-400 hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              <Icon className="h-6 w-6 flex-shrink-0 text-brand-700" aria-hidden="true" />
              <span>
                <span className="block font-medium text-gray-900">{title}</span>
                <span className="mt-0.5 block text-sm text-gray-600">{help}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
