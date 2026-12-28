import apiClient from '@/lib/api';
import { API_BASE_URL } from '@/lib/apiUrl';

export interface AccessKey {
  id: string;
  name: string;
  /** The last characters of the key. */
  hint: string;
  createdAt: string;
  lastUsedAt?: string | null;
}

export interface CreatedAccessKey extends AccessKey {
  /** Only given when the key is created. */
  key: string;
}

export const accessKeysApi = {
  getMine: async (): Promise<AccessKey[]> => (await apiClient.get<AccessKey[]>('/api/access-keys')).data,
  create: async (name: string): Promise<CreatedAccessKey> => (await apiClient.post<CreatedAccessKey>('/api/access-keys', { name })).data,
  delete: async (id: string): Promise<void> => { await apiClient.delete(`/api/access-keys/${id}`); },
};

/** Where an AI assistant connects. */
export const assistantAddress = () => `${API_BASE_URL || window.location.origin}/mcp`;
