import { useCallback, useEffect, useRef, useState } from 'react';
import type { AxiosResponse } from 'axios';
import apiClient from '@/lib/api';
import { AnalyticsResponse, AnalyticsQueryParams } from '@/types/analytics';
import { t } from '@/lib/i18nScreens';

/** The report for these choices. The previous one stays in data while the next one loads. */
export const useAnalytics = ({ period, startDate, endDate, userId }: AnalyticsQueryParams = { period: '30d' }) => {
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const lastRequest = useRef(0);

  const refetch = useCallback(async () => {
    const request = ++lastRequest.current;
    const params = new URLSearchParams();
    if (period) params.append('period', period);
    if (startDate) params.append('startDate', startDate);
    if (endDate) params.append('endDate', endDate);
    if (userId && userId !== 'all') params.append('userId', userId);

    setLoading(true);
    setError(null);
    try {
      const response: AxiosResponse<AnalyticsResponse> = await apiClient.get(`/api/analytics?${params.toString()}`);
      if (request === lastRequest.current) setData(response.data); // Else, other choices were made since
      return response.data;
    } catch (err) {
      console.error('Error fetching analytics:', err);
      if (request === lastRequest.current) setError(t('analytics.chargementImpossible'));
      return undefined;
    } finally {
      if (request === lastRequest.current) setLoading(false);
    }
  }, [period, startDate, endDate, userId]);

  useEffect(() => {
    refetch();
  }, [refetch]);

  return { data, loading, error, refetch };
};
