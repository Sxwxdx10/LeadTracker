import axios, { AxiosRequestConfig, AxiosResponse } from 'axios';
import { LoginRequest, RegisterRequest, ResetPasswordRequest, ConfirmResetPasswordRequest, RegisterWithInvitationRequest, InvitationValidationResponse, AuthResponse, RefreshTokenResponse } from '@/types/auth';
import { API_BASE_URL } from '@/lib/apiUrl';
import { inMyLanguage } from '@/lib/i18n';

// Configuration de l'API d'authentification
const authClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Access token is kept in memory only (ADR-001). Refresh token lives in an HttpOnly cookie.
let accessTokenMemory: string | null = null;
let tokenExpiryMemory: string | null = null;
// Refresh tokens rotate, so concurrent refresh calls must share one request.
let refreshInFlight: Promise<RefreshTokenResponse> | null = null;
// keepalive laisse la requête se terminer si la page est quittée. Sinon le navigateur perd le
// nouveau cookie, renvoie l'ancien, et l'API révoque toutes les sessions (réutilisation détectée).
// Reste possible si la page suivante rafraîchit avant l'arrivée du nouveau cookie.
const REFRESH_REQUEST_CONFIG: AxiosRequestConfig = {
  adapter: 'fetch',
  fetchOptions: { keepalive: true },
};

// Flag pour éviter les redirections multiples
let isAuthRedirecting = false;

/** La page mène elle-même à /login : un 401 ne doit plus rediriger. */
export const isLeavingSession = (): boolean => isAuthRedirecting;

const clearLegacyTokenStorage = () => {
  if (typeof window === 'undefined') return;
  localStorage.removeItem('accessToken');
  localStorage.removeItem('refreshToken');
};

// Intercepteur pour gérer les erreurs d'authentification
authClient.interceptors.response.use(
  (response) => response,
  (error) => {
    // Log l'erreur pour le débogage
    if (error.response) {
      console.error('Auth API Error:', {
        status: error.response.status,
        data: error.response.data,
        message: error.response.data?.message || error.response.data?.error || error.message
      });
    }
    
    // Ne pas rediriger si on est déjà en train de rediriger ou si on est sur la page de login
    if (error.response?.status === 401 && typeof window !== 'undefined' && !isAuthRedirecting) {
      const currentPath = window.location.pathname;
      if (!currentPath.includes('/login') && !currentPath.includes('/register')) {
        isAuthRedirecting = true;
        tokenUtils.clearTokens();
        window.location.replace('/login');
      }
    }
    return Promise.reject(error);
  }
);

// Services d'authentification
export const authApi = {
  // Connexion
  login: async (credentials: LoginRequest): Promise<AuthResponse> => {
    const response: AxiosResponse<AuthResponse> = await authClient.post('/api/auth/login', credentials);
    return response.data;
  },

  // Inscription
  register: async (data: RegisterRequest): Promise<AuthResponse> => {
    const response: AxiosResponse<AuthResponse> = await authClient.post('/api/auth/register', data);
    return response.data;
  },

  // Inscription via invitation
  registerWithInvitation: async (data: RegisterWithInvitationRequest): Promise<AuthResponse> => {
    const response: AxiosResponse<AuthResponse> = await authClient.post('/api/auth/register-with-invitation', data);
    return response.data;
  },

  // Valider un token d'invitation
  validateInvitationToken: async (token: string): Promise<InvitationValidationResponse> => {
    const response: AxiosResponse<InvitationValidationResponse> = await authClient.get(`/api/auth/validate-invitation?token=${token}`);
    return response.data;
  },

  // Rafraîchissement du token (cookie HttpOnly envoyé automatiquement)
  refreshToken: async (_refreshToken?: string): Promise<RefreshTokenResponse> => {
    if (!refreshInFlight) {
      refreshInFlight = authClient
        .post('/api/auth/refresh', {}, REFRESH_REQUEST_CONFIG)
        .then((response: AxiosResponse<RefreshTokenResponse>) => response.data)
        .finally(() => {
          refreshInFlight = null;
        });
    }
    return refreshInFlight;
  },

  // Demande de réinitialisation de mot de passe
  requestPasswordReset: async (data: ResetPasswordRequest): Promise<void> => {
    await authClient.post('/api/auth/forgot-password', data, inMyLanguage());
  },

  // Confirmation de réinitialisation de mot de passe
  confirmPasswordReset: async (data: ConfirmResetPasswordRequest): Promise<void> => {
    await authClient.post('/api/auth/confirm-reset-password', data);
  },

  // Vérification d'email
  verifyEmail: async (data: { email: string; token: string }): Promise<void> => {
    await authClient.post('/api/auth/verify-email', data);
  },

  // Renvoyer l'email de vérification
  resendVerificationEmail: async (data: { email: string; organizationDomain: string }): Promise<void> => {
    await authClient.post('/api/auth/resend-verification', data, inMyLanguage());
  },

  // Le compte vient d'être supprimé. La page reste ouverte pour le confirmer, puis redirige : les requêtes encore en cours,
  // comme les notifications, reçoivent un 401 qui ne doit pas fermer cette confirmation.
  endDeletedSession: (): void => {
    isAuthRedirecting = true;
    tokenUtils.clearTokens();
  },

  // Déconnexion
  logout: async (): Promise<void> => {
    // L'appelant redirige vers /login : l'intercepteur 401 ne doit pas lancer une seconde navigation.
    isAuthRedirecting = true;
    try {
      // L'API exige le token d'accès pour révoquer la session.
      const accessToken = tokenUtils.isTokenExpired()
        ? (await authApi.refreshToken()).accessToken
        : tokenUtils.getAccessToken();
      await authClient.post('/api/auth/logout', {}, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
    } catch (error) {
      // Ignorer les erreurs de déconnexion côté serveur
      console.warn('Logout request failed:', error);
    }
  },
};

// Utilitaires de gestion des tokens
export const tokenUtils = {
  // Sauvegarder les tokens
  saveTokens: (authResponse: AuthResponse) => {
    accessTokenMemory = authResponse.accessToken;
    tokenExpiryMemory = authResponse.expiresAt;
    if (typeof window === 'undefined') return;
    clearLegacyTokenStorage();
    localStorage.setItem('user', JSON.stringify(authResponse.user));
    localStorage.setItem('organization', JSON.stringify(authResponse.organization));
  },

  saveRefreshedTokens: (refreshResponse: RefreshTokenResponse) => {
    accessTokenMemory = refreshResponse.accessToken;
    tokenExpiryMemory = refreshResponse.expiresAt;
    clearLegacyTokenStorage();
  },

  // Récupérer le token d'accès
  getAccessToken: (): string | null => {
    return accessTokenMemory;
  },

  // Refresh token is stored in an HttpOnly cookie and is not readable from JS
  getRefreshToken: (): string | null => {
    return null;
  },

  // Récupérer les informations utilisateur
  getUser: (): any | null => {
    if (typeof window === 'undefined') return null;
    const userStr = localStorage.getItem('user');
    return userStr ? JSON.parse(userStr) : null;
  },

  // Récupérer les informations de l'organisation
  getOrganization: (): any | null => {
    if (typeof window === 'undefined') return null;
    const orgStr = localStorage.getItem('organization');
    return orgStr ? JSON.parse(orgStr) : null;
  },

  // Vérifier si le token est expiré
  isTokenExpired: (): boolean => {
    if (!tokenExpiryMemory) return true;
    
    const expiry = new Date(tokenExpiryMemory);
    const now = new Date();
    return now >= expiry;
  },

  // Nettoyer tous les tokens
  clearTokens: () => {
    accessTokenMemory = null;
    tokenExpiryMemory = null;
    if (typeof window === 'undefined') return;
    clearLegacyTokenStorage();
    localStorage.removeItem('user');
    localStorage.removeItem('organization');
    localStorage.removeItem('tokenExpiry');
  },
};

export default authClient;
