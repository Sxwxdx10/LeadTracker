import { authApi, tokenUtils } from '@/lib/auth';

// Simple API client wrapper for fetch requests
const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';

export async function apiRequest<T>(
  endpoint: string,
  options?: RequestInit
): Promise<T> {
  const token = typeof window !== 'undefined' ? tokenUtils.getAccessToken() : null;
  const organization = typeof window !== 'undefined' ? localStorage.getItem('organization') : null;
  
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options?.headers as Record<string, string>) || {}),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  if (organization) {
    try {
      const orgData = JSON.parse(organization);
      headers['X-Org-Id'] = orgData.id;
    } catch (e) {
      console.error('Failed to parse organization data:', e);
    }
  }

  const url = endpoint.startsWith('http') ? endpoint : `${API_BASE_URL}${endpoint}`;

  let response = await fetch(url, { ...options, headers, credentials: 'include' });

  // The access token is only kept in memory, so it is missing after a page reload and expires while the page is open.
  if (response.status === 401) {
    const refreshed = await authApi.refreshToken();
    tokenUtils.saveRefreshedTokens(refreshed);
    headers['Authorization'] = `Bearer ${refreshed.accessToken}`;
    response = await fetch(url, { ...options, headers, credentials: 'include' });
  }

  if (!response.ok) {
    const error = await response.text();
    throw new Error(error || `API request failed: ${response.status}`);
  }

  // Handle 204 No Content
  if (response.status === 204) {
    return undefined as T;
  }

  return response.json();
}
