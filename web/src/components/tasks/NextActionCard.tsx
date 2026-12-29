'use client';

import Link from 'next/link';
import { Check, Mail, Pencil, Phone, Trash2 } from 'lucide-react';
import { PostponeMenu, type PostponeMenuProps } from '@/components/tasks/PostponeMenu';
import { Button, buttonVariants } from '@/components/ui/button';
import { t } from '@/lib/i18nScreens';
import { formatDue } from '@/lib/taskLabels';
import { cn } from '@/lib/utils';
import type { Lead } from '@/types/lead';
import type { Task } from '@/types/task';

/** The gold of the page: there is one at most, for the one thing to do now. */
export function GoldCard({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section aria-label={label} className="rounded-lg border border-gold-300 bg-gold-50 p-4 sm:p-5">
      <p className="flex items-center gap-2 text-sm font-semibold text-gold-800">
        <span className="h-2 w-2 rounded-full bg-gold-500" aria-hidden="true" />
        {label}
      </p>
      {children}
    </section>
  );
}

/** Call and email buttons of a lead. The first one is green unless something else on the page is. */
export function ContactButtons({ lead, quiet = false, emailFirst = false }: { lead: Lead; quiet?: boolean; emailFirst?: boolean }) {
  const name = lead.firstName || lead.title;
  const ways = [
    { href: lead.phoneNumber && `tel:${lead.phoneNumber}`, text: t('nextAction.appeler', { name }), icon: Phone },
    { href: lead.email && `mailto:${lead.email}`, text: t('nextAction.ecrire', { name }), icon: Mail },
  ].filter((way) => way.href);
  if (emailFirst) ways.reverse();

  return (
    <>
      {ways.map(({ href, text, icon: Icon }, index) => (
        <a key={href} href={href} className={cn(buttonVariants({ variant: index === 0 && !quiet ? 'default' : 'outline' }), 'max-w-full')}>
          <Icon className="mr-2 h-4 w-4 flex-shrink-0" aria-hidden="true" />
          <span className="truncate">{text}</span>
        </a>
      ))}
    </>
  );
}

interface NextActionCardProps {
  task: Task;
  lead?: Lead | undefined;
  onComplete: (task: Task) => void;
  /** Asks for another day, chosen in a menu */
  onPostpone?: PostponeMenuProps['onPostpone'];
  onEdit?: (task: Task) => void;
  onDelete?: (task: Task) => void;
  /** On the page of the lead, its name is already at the top */
  onLeadPage?: boolean;
}

export function NextActionCard({ task, lead, onComplete, onPostpone, onEdit, onDelete, onLeadPage = false }: NextActionCardProps) {
  const isLate = new Date(task.dueDate) < new Date();
  const canContact = Boolean(lead?.phoneNumber || lead?.email);
  const about = [task.leadTitle, lead?.company].filter((text, index, all) => text && all.indexOf(text) === index).join(', ');

  return (
    <GoldCard label={t('nextAction.titre')}>
      <h3 className="mt-2 break-words text-xl font-bold text-gray-900 sm:text-2xl">{task.title}</h3>
      <p className="mt-1 flex flex-wrap gap-x-3 text-sm text-gray-700">
        <time dateTime={task.dueDate} className={cn('font-medium', isLate && 'text-red-700')}>{formatDue(task.dueDate)}</time>
        {!onLeadPage && about && (
          task.leadId ? <Link href={`/leads/${task.leadId}`} className="hover:underline">{about}</Link> : <span>{about}</span>
        )}
      </p>
      {task.description && <p className="mt-2 text-sm text-gray-700">{task.description}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        {canContact && lead && <ContactButtons lead={lead} emailFirst={task.type === 'Email'} />}
        <Button type="button" variant={canContact ? 'outline' : 'default'} onClick={() => onComplete(task)}>
          <Check className="mr-2 h-4 w-4" aria-hidden="true" />
          {t('nextAction.fait')}
        </Button>
        {onPostpone && <PostponeMenu task={task} onPostpone={onPostpone} />}
        {(onEdit || onDelete) && (
          <div className="ml-auto flex">
            {onEdit && (
              <Button type="button" variant="ghost" size="icon" title={t('common.edit')} aria-label={t('tasks.modifierTache')} onClick={() => onEdit(task)}>
                <Pencil className="h-4 w-4" aria-hidden="true" />
              </Button>
            )}
            {onDelete && (
              <Button type="button" variant="ghost" size="icon" title={t('common.delete')} aria-label={t('tasks.supprimerTache')} onClick={() => onDelete(task)}>
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </Button>
            )}
          </div>
        )}
      </div>
    </GoldCard>
  );
}
