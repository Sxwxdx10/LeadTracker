import axios from 'axios';
import { TaskQueryParams, CreateTaskDto, UpdateTaskDto, Task, PaginatedTasksResponse, Activity, CreateActivityDto, CompleteActivityDto, Comment, CreateCommentDto, UpdateCommentDto, Attachment, UploadAttachmentDto } from '@/types/task';
import { tokenUtils } from '@/lib/auth';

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

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    if (typeof window !== 'undefined' && error.response?.status === 401 && originalRequest && !originalRequest._retry) {
      originalRequest._retry = true;
      const { authApi, tokenUtils: authTokens } = await import('./auth');
      const response = await authApi.refreshToken();
      authTokens.saveRefreshedTokens(response);
      originalRequest.headers.Authorization = `Bearer ${response.accessToken}`;
      return apiClient(originalRequest);
    }
    return Promise.reject(error);
  }
);

// Services API pour les tâches
export const tasksApi = {
  // Récupérer la liste paginée des tâches
  getTasks: async (params?: TaskQueryParams): Promise<PaginatedTasksResponse> => {
    const queryParams = new URLSearchParams();
    
    if (params?.page) queryParams.append('pageNumber', params.page.toString());
    if (params?.pageSize) queryParams.append('pageSize', params.pageSize.toString());
    if (params?.leadId) queryParams.append('leadId', params.leadId);
    if (params?.status) queryParams.append('status', params.status);
    if (params?.priority) queryParams.append('priority', params.priority);
    if (params?.type) queryParams.append('type', params.type);
    if (params?.assignedUserId) queryParams.append('assignedUserId', params.assignedUserId);
    if (params?.sortBy) queryParams.append('sortBy', params.sortBy);
    if (params?.sortDirection) queryParams.append('sortDirection', params.sortDirection);
    
    const response = await apiClient.get(`/api/tasks?${queryParams.toString()}`);
    return response.data;
  },

  // Récupérer les tâches par lead
  getTasksByLead: async (leadId: string): Promise<Task[]> => {
    const response = await apiClient.get(`/api/tasks/lead/${leadId}`);
    return response.data;
  },

  // Récupérer une tâche par ID
  getTask: async (id: string): Promise<Task> => {
    const response = await apiClient.get(`/api/tasks/${id}`);
    return response.data;
  },

  // Créer une nouvelle tâche
  createTask: async (data: CreateTaskDto): Promise<Task> => {
    const response = await apiClient.post('/api/tasks', data);
    return response.data;
  },

  // Mettre à jour une tâche. L'API remplace toute la tâche : ce qui n'est pas envoyé serait effacé.
  updateTask: async (id: string, changes: UpdateTaskDto): Promise<Task> => {
    const { data: current } = await apiClient.get<Task>(`/api/tasks/${id}`);
    const updated = { ...current, ...changes };
    const reminderChanged =
      new Date(updated.dueDate).getTime() !== new Date(current.dueDate).getTime() ||
      updated.hasReminder !== current.hasReminder ||
      updated.reminderMinutesBefore !== current.reminderMinutesBefore;
    if (reminderChanged && updated.reminderMinutesBefore != null) {
      // L'API recalcule le moment du rappel à partir de l'échéance
      delete updated.reminderAt;
    }
    const response = await apiClient.put(`/api/tasks/${id}`, updated);
    return response.data;
  },

  // Supprimer une tâche
  deleteTask: async (id: string): Promise<void> => {
    await apiClient.delete(`/api/tasks/${id}`);
  },

  // Marquer une tâche comme terminée
  completeTask: async (id: string): Promise<Task> => {
    const response = await apiClient.post(`/api/tasks/${id}/complete`);
    return response.data;
  },

  // Récupérer les activités d'un lead
  getActivities: async (leadId: string): Promise<Activity[]> => {
    const response = await apiClient.get(`/api/activities/lead/${leadId}`);
    return response.data;
  },

  // Créer une activité
  createActivity: async (data: CreateActivityDto): Promise<Activity> => {
    const response = await apiClient.post('/api/activities', data);
    return response.data;
  },

  // Marquer une activité comme terminée
  completeActivity: async (id: string, data: CompleteActivityDto): Promise<Activity> => {
    const response = await apiClient.post(`/api/activities/${id}/complete`, data);
    return response.data;
  },

  // Supprimer une activité
  deleteActivity: async (id: string): Promise<void> => {
    await apiClient.delete(`/api/activities/${id}`);
  },

  // Récupérer les commentaires d'un lead
  getComments: async (leadId: string): Promise<Comment[]> => {
    const response = await apiClient.get(`/api/comments/lead/${leadId}`);
    return response.data;
  },

  // Créer un commentaire
  createComment: async (data: CreateCommentDto): Promise<Comment> => {
    const response = await apiClient.post('/api/comments', data);
    return response.data;
  },

  // Mettre à jour un commentaire
  updateComment: async (id: string, data: UpdateCommentDto): Promise<Comment> => {
    const response = await apiClient.put(`/api/comments/${id}`, data);
    return response.data;
  },

  // Supprimer un commentaire
  deleteComment: async (id: string): Promise<void> => {
    await apiClient.delete(`/api/comments/${id}`);
  },

  // Récupérer les pièces jointes d'un lead
  getAttachments: async (leadId: string): Promise<Attachment[]> => {
    const response = await apiClient.get(`/api/attachments/lead/${leadId}`);
    return response.data;
  },

  // Envoyer une pièce jointe
  uploadAttachment: async (data: UploadAttachmentDto, timeout?: number): Promise<Attachment> => {
    const formData = new FormData();
    formData.append('file', data.file);
    formData.append('leadId', data.leadId);
    if (data.description) {
      formData.append('description', data.description);
    }

    const response = await apiClient.post('/api/attachments', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
      ...(timeout !== undefined && { timeout }),
    });
    return response.data;
  },

  // Récupérer le contenu d'une pièce jointe
  downloadAttachment: async (id: string): Promise<Blob> => {
    const response = await apiClient.get(`/api/attachments/${id}/download`, { responseType: 'blob' });
    return response.data;
  },

  // Supprimer une pièce jointe
  deleteAttachment: async (id: string): Promise<void> => {
    await apiClient.delete(`/api/attachments/${id}`);
  },
};

export default tasksApi;
