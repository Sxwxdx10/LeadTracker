import axios, { AxiosResponse } from 'axios';
import { Lead, CreateLeadDto, UpdateLeadDto, LeadQueryParams, PaginatedLeadsResponse, LeadStats, Stage, SearchSuggestion, DeleteLeadConfirmation, CaptureLeadRequest } from '@/types/lead';
import type { Task } from '@/types/task';
import { tokenUtils } from '@/lib/auth';
import { hasNoResponse } from '@/lib/requestErrors';

// Configuration de l'API
const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Intercepteur pour ajouter le token d'authentification
apiClient.interceptors.request.use(
  (config) => {
    if (typeof window !== 'undefined') {
      const token = tokenUtils.getAccessToken();
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
      
      // Compatibility header: backend requires it to match the JWT org_id claim
      const organization = localStorage.getItem('organization');
      if (organization) {
        const orgData = JSON.parse(organization);
        config.headers['X-Org-Id'] = orgData.id;
      }
    }
    
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Flag pour éviter les redirections multiples
let isRedirecting = false;

// Intercepteur pour gérer les erreurs
apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    
    // Ne pas traiter les erreurs si on est déjà en train de rediriger
    if (isRedirecting) {
      return Promise.reject(error);
    }
    
    // Si erreur 401 et pas déjà en cours de rafraîchissement (uniquement côté client)
    if (typeof window !== 'undefined' && error.response?.status === 401 && !originalRequest._retry) {
      originalRequest._retry = true;
      
      try {
        const { authApi, tokenUtils: authTokens } = await import('./auth');
        const response = await authApi.refreshToken();
        authTokens.saveRefreshedTokens(response);
        
        originalRequest.headers.Authorization = `Bearer ${ response.accessToken }`;
        return apiClient(originalRequest);
      } catch (refreshError) {
        if (hasNoResponse(refreshError)) {
          return Promise.reject(refreshError);
        }
        if (typeof window !== 'undefined' && !window.location.pathname.includes('/login')) {
          isRedirecting = true;
          tokenUtils.clearTokens();
          window.location.replace('/login');
        }
        return Promise.reject(refreshError);
      }
    }
    
    // Pour les erreurs réseau (404, timeout, etc.), ne pas rediriger automatiquement
    // Seulement logger l'erreur
    if (error.code === 'ERR_NETWORK' || error.code === 'ECONNREFUSED' || error.response?.status === 404) {
      console.error('API Error (Network/404):', error.message || error.response?.statusText);
      // Ne pas rejeter pour les erreurs 404 sur certaines routes (comme les endpoints optionnels)
      if (originalRequest?.url?.includes('/organization/')) {
        // Ces endpoints sont optionnels, retourner une erreur silencieuse
        return Promise.reject(error);
      }
    }
    
    console.error('API Error:', error);
    return Promise.reject(error);
  }
);

// Services API pour les leads
export const leadsApi = {
  // Get search suggestions for full-text search
  getSearchSuggestions: async (query: string, limit: number = 10): Promise<SearchSuggestion[]> => {
    const response: AxiosResponse<SearchSuggestion[]> = await apiClient.get(
      `/api/leads/search-suggestions?query=${encodeURIComponent(query)}&limit=${limit}`
    );
    return response.data;
  },

  // Récupérer la liste paginée des leads
  getLeads: async (params?: LeadQueryParams): Promise<PaginatedLeadsResponse> => {
    const queryParams = new URLSearchParams();
    
    if (params?.page) queryParams.append('pageNumber', params.page.toString());
    if (params?.pageSize) queryParams.append('pageSize', params.pageSize.toString());
    if (params?.searchTerm) queryParams.append('searchTerm', params.searchTerm);
    if (params?.stageId) queryParams.append('stageId', params.stageId);
    if (params?.assignedUserId) queryParams.append('assignedUserId', params.assignedUserId);
    if (params?.sortBy) queryParams.append('sortBy', params.sortBy);
    if (params?.sortDirection) queryParams.append('sortDirection', params.sortDirection);
    if (params?.status) queryParams.append('status', params.status);
    if (params?.createdFrom) queryParams.append('createdFrom', params.createdFrom);
    if (params?.createdTo) queryParams.append('createdTo', params.createdTo);
    params?.stageIds?.forEach((id) => queryParams.append('stageIds', id));
    params?.assignedUserIds?.forEach((id) => queryParams.append('assignedUserIds', id));
    params?.statuses?.forEach((status) => queryParams.append('statuses', status));
    params?.companies?.forEach((company) => queryParams.append('companies', company));
    if (params?.minValue !== undefined) queryParams.append('minValue', params.minValue.toString());
    if (params?.maxValue !== undefined) queryParams.append('maxValue', params.maxValue.toString());
    if (params?.minProbability !== undefined) queryParams.append('minProbability', params.minProbability.toString());
    if (params?.maxProbability !== undefined) queryParams.append('maxProbability', params.maxProbability.toString());
    
    const response: AxiosResponse<PaginatedLeadsResponse> = await apiClient.get(
      `/api/leads?${queryParams.toString()}`
    );
    
    return response.data;
  },

  // Récupérer un lead par ID
  getLead: async (id: string): Promise<Lead> => {
    const response: AxiosResponse<Lead> = await apiClient.get(`/api/leads/${id}`);
    return response.data;
  },

  // Créer un nouveau lead
  createLead: async (data: CreateLeadDto): Promise<Lead> => {
    const response: AxiosResponse<Lead> = await apiClient.post('/api/leads', data);
    return response.data;
  },

  // Enregistrer un lead capturé et sa prochaine étape, ensemble
  captureLead: async (data: CaptureLeadRequest): Promise<{ lead: Lead; nextStep: Task }> => {
    const response = await apiClient.post<{ lead: Lead; nextStep: Task }>('/api/leads/capture', data);
    return response.data;
  },

  // Transformer une note vocale en texte. L'audio n'est pas conservé.
  transcribe: async (file: File, signal?: AbortSignal): Promise<string> => {
    const formData = new FormData();
    formData.append('file', file);
    const response = await apiClient.post<{ text: string }>('/api/leads/capture/transcript', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 120_000, // Long enough for 10 MB on a slow phone
      ...(signal && { signal }),
    });
    return response.data.text;
  },

  // Mettre à jour un lead
  updateLead: async (id: string, data: UpdateLeadDto): Promise<Lead> => {
    const response: AxiosResponse<Lead> = await apiClient.put(`/api/leads/${id}`, data);
    return response.data;
  },

  // Supprimer un lead
  deleteLead: async (id: string, confirmation?: DeleteLeadConfirmation): Promise<void> => {
    await apiClient.delete(`/api/leads/${id}`, ...(confirmation ? [{ data: confirmation }] : []));
  },

  // Récupérer les statistiques des leads
  getLeadStats: async (): Promise<LeadStats> => {
    const response: AxiosResponse<LeadStats> = await apiClient.get('/api/leads/stats');
    return response.data;
  },
};

// Services API pour les stages
export const stagesApi = {
  // Récupérer tous les stages
  getStages: async (): Promise<Stage[]> => {
    const response: AxiosResponse<Stage[]> = await apiClient.get('/api/stages');
    return response.data;
  },

  // Récupérer un stage par ID
  getStage: async (id: string): Promise<Stage> => {
    const response: AxiosResponse<Stage> = await apiClient.get(`/api/stages/${id}`);
    return response.data;
  },

  createStage: async (data: { name: string; description?: string; color?: string }): Promise<Stage> => {
    const response: AxiosResponse<Stage> = await apiClient.post('/api/stages', data);
    return response.data;
  },

  updateStage: async (id: string, data: { name: string; description?: string; color?: string }): Promise<Stage> => {
    const response: AxiosResponse<Stage> = await apiClient.put(`/api/stages/${id}`, data);
    return response.data;
  },
};

export default apiClient;
