import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/hooks/useToast';
import { t } from '@/lib/i18nScreens';

/**
 * The activities, comments or attachments of a lead. `run` does an action, shows the message if it fails,
 * loads the list again and tells whether the action worked, so a form keeps its text when it did not.
 */
export function useLeadRecords<T>(kind: string, leadId: string, load: (leadId: string) => Promise<T[]>) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const queryKey = ['lead-records', leadId, kind];
  const { data, isLoading, isLoadingError } = useQuery({ queryKey, queryFn: () => load(leadId), enabled: !!leadId });

  const run = async (action: () => Promise<unknown>, failure: string): Promise<boolean> => {
    try {
      await action();
      return true;
    } catch (error) {
      console.error(failure, error);
      toast.error(t('common.error'), failure);
      return false;
    } finally {
      await queryClient.invalidateQueries({ queryKey });
    }
  };

  return { records: data ?? [], isLoading, isLoadingError, run };
}
