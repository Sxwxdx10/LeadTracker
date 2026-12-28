'use client';

import React, { useId, useRef, useState } from 'react';
import { ArrowPathIcon, CheckCircleIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { SELECT_CLASS, TASK_TYPES, useAssignees } from '@/components/leads/capture/nextStepChoices';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/useToast';
import { nextWorkingDay, toDueDate } from '@/lib/dueDate';
import { getLocale, plural, t } from '@/lib/i18nScreens';
import type { ImportChoices, ImportField, ImportPreview, ImportResult, ImportRow } from '@/lib/leadImportApi';
import type { TaskType } from '@/types/task';
import { describeImport, describeProblem, leadsToImport } from './importResult';

const showDate = (date: string) => new Date(`${date}T00:00`).toLocaleDateString(getLocale(), { dateStyle: 'medium' });

/** What a column of the file can fill, and how the preview shows it */
const FIELDS: { name: ImportField; readonly label: string; show: (row: ImportRow) => React.ReactNode }[] = [
  { name: 'fullname', get label() { return t('leads.nomComplet'); }, show: (row) => [row.firstName, row.lastName].filter(Boolean).join(' ') },
  { name: 'firstname', get label() { return t('common.prenom2'); }, show: (row) => row.firstName },
  { name: 'lastname', get label() { return t('common.nom'); }, show: (row) => row.lastName },
  { name: 'company', get label() { return t('leads.societe'); }, show: (row) => row.company },
  { name: 'email', get label() { return t('common.email2'); }, show: (row) => row.email },
  { name: 'phonenumber', get label() { return t('common.telephone'); }, show: (row) => row.phoneNumber },
  { name: 'jobtitle', get label() { return t('common.poste'); }, show: (row) => row.jobTitle },
  { name: 'estimatedvalue', get label() { return t('common.valeur'); }, show: (row) => row.estimatedValue?.toLocaleString(getLocale()) },
  { name: 'probability', get label() { return t('common.probabilite'); }, show: (row) => row.probability },
  { name: 'source', get label() { return t('common.source'); }, show: (row) => row.source },
  { name: 'notes', get label() { return t('common.notes'); }, show: (row) => row.notes },
  { name: 'nextstepdate', get label() { return t('leads.dateProchaineEtape'); }, show: (row) => row.nextStepDate && showDate(row.nextStepDate) },
];

const DEFAULT_CHOICES: ImportChoices = { columnMapping: {}, skipFirstRow: true, skipDuplicates: true };

export const firstPreviewChoices = (): ImportChoices => ({ ...DEFAULT_CHOICES });

/** What the server answered, else what the browser says, else the given text */
export function importErrorText(error: any, otherwise: string): string {
  return error?.response?.data?.title || error?.response?.data?.message || error?.message || otherwise;
}

interface ImportReviewProps {
  /** The preview with the columns the server found */
  firstPreview: ImportPreview;
  loadPreview: (choices: ImportChoices) => Promise<ImportPreview>;
  runImport: (choices: ImportChoices) => Promise<ImportResult>;
  /** Goes back to the choice of a file or a sheet */
  restart: { label: string; onClick: () => void };
  onImported: () => void;
  onCancel: () => void;
}

/**
 * The last step of an Excel, CSV or Google Sheets import: what each column fills, the rows that will be created or
 * skipped, and the next step of the leads. Nothing is saved before the user confirms.
 */
export function ImportReview({ firstPreview, loadPreview, runImport, restart, onImported, onCancel }: ImportReviewProps) {
  const id = useId();
  const toast = useToast();
  const { currentUserId, choices: assignees } = useAssignees();
  const [preview, setPreview] = useState(firstPreview);
  const [choices, setChoices] = useState(DEFAULT_CHOICES);
  const [status, setStatus] = useState<'ready' | 'loading' | 'importing'>('ready');
  const lastRequest = useRef(0);
  const shownChoices = useRef(DEFAULT_CHOICES);

  const [forEveryLead, setForEveryLead] = useState(false);
  const [type, setType] = useState<TaskType>('Follow-up');
  const [dueDate, setDueDate] = useState(nextWorkingDay);
  const [chosenUserId, setChosenUserId] = useState('');

  const fieldOf = (column: { name: string; field?: ImportField | null }): ImportField | '' => choices.columnMapping[column.name] ?? column.field ?? '';
  const shownFields = FIELDS.filter((field) => preview.columns.some((column) => column.field === field.name));
  const hasDates = shownFields.some((field) => field.name === 'nextstepdate');
  const toImport = leadsToImport(preview);
  const skipped = preview.totalRows - toImport;
  const hiddenSkipped = skipped - preview.previewRows.filter((row) => !row.isValid || row.isDuplicate).length;

  const previewAgain = async (next: ImportChoices) => {
    const request = ++lastRequest.current;
    setChoices(next);
    setStatus('loading');
    try {
      const answer = await loadPreview(next);
      if (request !== lastRequest.current) return; // Another change was made since
      // The file could not be read this time, such as a sheet that is no longer shared: keep what is shown
      if (answer.totalRows === 0 && answer.errors[0]) throw new Error(answer.errors[0]);
      shownChoices.current = next;
      setPreview(answer);
    } catch (error) {
      if (request !== lastRequest.current) return;
      console.error('Error previewing the import:', error);
      setChoices(shownChoices.current);
      toast.error(t('common.error'), importErrorText(error, t('leads.erreurApercu')));
    }
    setStatus('ready');
  };

  /** A field comes from one column: choosing it here takes it from the column that had it. */
  const chooseField = (name: string, field: ImportField | '') => {
    void previewAgain({
      ...choices,
      columnMapping: Object.fromEntries(preview.columns.map((column) => {
        if (column.name === name) return [column.name, field];
        const current = fieldOf(column);
        return [column.name, current === field ? '' : current];
      })),
    });
  };

  const handleImport = async () => {
    setStatus('importing');
    const assignedUserId = chosenUserId || currentUserId;
    try {
      const result = await runImport({
        ...choices,
        ...((forEveryLead || hasDates) && {
          nextStep: {
            title: t('leads.relancerLead', { leadName: '{lead}' }),
            type,
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            ...(forEveryLead && { dueDate: toDueDate(dueDate) }),
            ...(assignedUserId && { assignedUserId }),
          },
        }),
      });
      const { type: kind, title, description } = describeImport(result);
      toast.custom(kind, title, description);
      onImported();
    } catch (error) {
      console.error('Error importing the leads:', error);
      toast.error(t('common.error'), importErrorText(error, t('leads.erreurLorsImport')));
      setStatus('ready');
    }
  };

  if (status === 'importing') {
    return (
      <div role="status" className="flex flex-col items-center justify-center py-12">
        <div className="mb-4 h-16 w-16 animate-spin rounded-full border-b-2 border-brand-600" />
        <p className="text-lg font-medium text-gray-900">{t('leads.importCours')}</p>
        <p className="text-sm text-gray-500">{t('leads.veuillezPatienter')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <dl className="grid grid-cols-3 gap-2 sm:gap-4" aria-live="polite">
        <Count label={t('leads.lignesTotales')} value={preview.totalRows} className="border-gray-200 bg-gray-50 text-gray-900" />
        <Count label={t('leads.leadsACreer')} value={toImport} className="border-green-200 bg-green-50 text-green-700" />
        <Count label={t('leads.lignesIgnorees')} value={skipped} className="border-red-200 bg-red-50 text-red-700" />
      </dl>

      {/* The file itself could not be read. The problem of a row is shown on its row. */}
      {preview.totalRows === 0 && preview.errors.map((error) => <Notice key={error}>{error}</Notice>)}

      {preview.columns.length > 0 && (
        <section aria-labelledby={`${id}-columns`} className="space-y-3">
          <div>
            <h4 id={`${id}-columns`} className="font-medium text-gray-900">{t('leads.colonnesFichier')}</h4>
            <p className="text-sm text-gray-600">{t('leads.colonnesFichierAide')}</p>
          </div>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {preview.columns.map((column, index) => (
              <li key={column.name} className="grid grid-cols-2 items-center gap-3 rounded-lg border border-gray-200 p-3">
                <div className="min-w-0">
                  <Label htmlFor={`${id}-column-${index}`} className="block truncate" title={column.name}>{column.name}</Label>
                  <p className="truncate text-xs text-gray-500" title={column.sample ?? undefined}>{column.sample || t('leads.colonneVide')}</p>
                </div>
                <select
                  id={`${id}-column-${index}`}
                  className={SELECT_CLASS}
                  value={fieldOf(column)}
                  onChange={(event) => chooseField(column.name, event.target.value as ImportField | '')}
                >
                  <option value="">{t('leads.nePasImporter')}</option>
                  {FIELDS.map((field) => <option key={field.name} value={field.name}>{field.label}</option>)}
                </select>
              </li>
            ))}
          </ul>
          {preview.dayFirst != null && (
            <div className="space-y-2">
              {preview.datesDisagree && <Notice>{t('leads.datesContradictoires')}</Notice>}
              {preview.dayFirstIsAGuess && <Notice>{t('leads.ordreDatesIncertain')}</Notice>}
              <div className="sm:w-1/2">
                <Label htmlFor={`${id}-order`}>{t('leads.ordreDates')}</Label>
                <select
                  id={`${id}-order`}
                  className={SELECT_CLASS}
                  value={String(choices.dayFirst ?? preview.dayFirst)}
                  onChange={(event) => void previewAgain({ ...choices, dayFirst: event.target.value === 'true' })}
                >
                  <option value="true">{t('leads.jourMoisAnnee')}</option>
                  <option value="false">{t('leads.moisJourAnnee')}</option>
                </select>
              </div>
            </div>
          )}
        </section>
      )}

      {preview.previewRows.length > 0 && (
        <section aria-labelledby={`${id}-rows`} aria-busy={status === 'loading'} className="overflow-hidden rounded-lg border border-gray-200">
          <h4 id={`${id}-rows`} className="border-b border-gray-200 bg-gray-50 px-4 py-2 font-medium text-gray-900">
            {skipped > 0 ? t('leads.apercuAvecIgnorees') : t('leads.apercuPremieresLignes', { count: preview.previewRows.length })}
          </h4>
          <div className={`max-h-80 overflow-auto ${status === 'loading' ? 'opacity-50' : ''}`} tabIndex={0} role="group" aria-labelledby={`${id}-rows`}>
            <table className="w-full text-sm">
              <thead className="border-b border-gray-200 bg-gray-50 text-left text-xs uppercase text-gray-500">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">#</th>
                  <th scope="col" className="px-4 py-2 font-medium">{t('common.statut')}</th>
                  {shownFields.map((field) => <th key={field.name} scope="col" className="px-4 py-2 font-medium">{field.label}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {preview.previewRows.map((row) => (
                  <tr key={row.rowNumber} className={!row.isValid ? 'bg-red-50' : row.isDuplicate ? 'bg-yellow-50' : 'bg-white'}>
                    <td className="px-4 py-2 text-gray-900">{row.rowNumber}</td>
                    <td className="min-w-[14rem] px-4 py-2"><RowStatus row={row} /></td>
                    {shownFields.map((field) => (
                      <td key={field.name} className="max-w-[16rem] truncate whitespace-nowrap px-4 py-2 text-gray-900">{field.show(row)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {hiddenSkipped > 0 && (
            <p className="border-t border-gray-200 px-4 py-2 text-sm text-gray-600">
              {t('leads.autresLignesIgnorees', { count: hiddenSkipped, s: plural(hiddenSkipped) })}
            </p>
          )}
        </section>
      )}

      {toImport > 0 && (
        <fieldset className="space-y-4 rounded-lg border border-brand-200 bg-brand-50 p-4">
          <legend className="px-1 font-medium text-brand-900">{t('leads.prochaineEtape')}</legend>
          {hasDates && <p className="text-sm text-brand-900">{t('leads.datesDuFichier')}</p>}
          {preview.pastDates > 0 && <Notice>{t('leads.datesPassees', { count: preview.pastDates })}</Notice>}
          <label className="flex items-start gap-2 text-sm text-gray-900">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 rounded border-gray-300 text-brand-600 focus:ring-brand-500"
              checked={forEveryLead}
              onChange={(event) => setForEveryLead(event.target.checked)}
            />
            {hasDates ? t('leads.prochaineEtapeAutresLeads') : t('leads.prochaineEtapeChaqueLead')}
          </label>
          {(forEveryLead || hasDates) && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <Label htmlFor={`${id}-type`}>{t('leads.typeProchaineEtape')}</Label>
                <select id={`${id}-type`} className={SELECT_CLASS} value={type} onChange={(event) => setType(event.target.value as TaskType)}>
                  {TASK_TYPES.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
                </select>
              </div>
              <div>
                <Label htmlFor={`${id}-user`}>{t('tasks.assigner')}</Label>
                <select id={`${id}-user`} className={SELECT_CLASS} value={chosenUserId || currentUserId} onChange={(event) => setChosenUserId(event.target.value)}>
                  {assignees.map((choice) => <option key={choice.id} value={choice.id}>{choice.fullName}</option>)}
                </select>
              </div>
              {forEveryLead && (
                <div>
                  <Label htmlFor={`${id}-date`}>{t('tasks.dateEcheance')}</Label>
                  <Input id={`${id}-date`} type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
                </div>
              )}
            </div>
          )}
          {forEveryLead && !dueDate && <p role="alert" className="text-sm text-red-700">{t('tasks.dateEcheanceRequise')}</p>}
        </fieldset>
      )}

      <div className="flex flex-wrap justify-between gap-3 border-t pt-4">
        <Button type="button" variant="outline" onClick={restart.onClick}>
          <ArrowPathIcon className="mr-2 h-4 w-4" aria-hidden="true" />
          {restart.label}
        </Button>
        <div className="flex flex-wrap gap-3">
          <Button type="button" variant="outline" onClick={onCancel}>{t('common.cancel')}</Button>
          <Button
            type="button"
            onClick={() => void handleImport()}
            disabled={status === 'loading' || toImport === 0 || (forEveryLead && !dueDate)}
          >
            {t('leads.importerLead', { preview: toImport, s: plural(toImport) })}
          </Button>
        </div>
      </div>
    </div>
  );
}

function Count({ label, value, className }: { label: string; value: number; className: string }) {
  return (
    <div className={`flex flex-col-reverse justify-end rounded-lg border p-3 sm:p-4 ${className}`}>
      <dt className="text-sm">{label}</dt>
      <dd className="text-2xl font-bold">{value}</dd>
    </div>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-lg border border-yellow-200 bg-yellow-50 p-3 text-sm text-yellow-800">
      <ExclamationTriangleIcon className="mt-0.5 h-5 w-5 flex-shrink-0 text-yellow-500" aria-hidden="true" />
      <p>{children}</p>
    </div>
  );
}

function RowStatus({ row }: { row: ImportRow }) {
  if (!row.isValid) {
    return (
      <div className="text-xs text-red-700">
        <span className="font-medium">{t('leads.ligneIgnoree')}</span>
        <ul>{[...new Set(row.problems.map(describeProblem))].map((reason) => <li key={reason}>{reason}</li>)}</ul>
      </div>
    );
  }
  if (row.isDuplicate) {
    return (
      <div className="text-xs text-yellow-800">
        <span className="font-medium">{t('leads.ligneIgnoree')}</span>
        <p>{row.duplicateOfRow ? t('leads.memeCourrielLigne', { row: row.duplicateOfRow }) : t('leads.courrielDejaDansLeads')}</p>
      </div>
    );
  }
  return (
    <span className="flex items-center gap-1 text-xs text-green-700">
      <CheckCircleIcon className="h-5 w-5 text-green-500" aria-hidden="true" />
      {t('leads.seraCree')}
    </span>
  );
}
