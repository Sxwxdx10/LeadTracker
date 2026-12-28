import { nextWorkingDay, toDueDate } from '@/lib/dueDate';
import { t } from '@/lib/i18nScreens';
import type { Lead } from '@/types/lead';
import type { Task } from '@/types/task';

/** What to suggest when nothing is planned with a lead: reach them again on the next working day. */
export function followUpFor(lead: Lead): Pick<Task, 'title' | 'type' | 'dueDate'> {
  const name = `${lead.firstName || ''} ${lead.lastName || ''}`.trim();
  return {
    title: t('leads.relancerLead', { leadName: name || lead.company || lead.title }).slice(0, 200),
    type: lead.phoneNumber ? 'Call' : lead.email ? 'Email' : 'Follow-up',
    dueDate: toDueDate(nextWorkingDay()),
  };
}
