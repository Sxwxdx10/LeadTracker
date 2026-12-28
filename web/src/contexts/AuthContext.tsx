'use client';

import React, { createContext, useContext, useReducer, useEffect, useRef, ReactNode } from 'react';
import { authApi, tokenUtils } from '@/lib/auth';
import { hasNoResponse } from '@/lib/requestErrors';
import { AuthState, AuthContextType, LoginRequest, RegisterRequest, RegisterWithInvitationRequest, UserInfo, OrganizationInfo } from '@/types/auth';
import { t } from '@/lib/i18n';
// Import removed - will use direct toast calls

// État initial
const initialState: AuthState = {
  user: null,
  organization: null,
  accessToken: null,
  refreshToken: null,
  isAuthenticated: false,
  isLoading: true,
  error: null,
};

// Types d'actions
type AuthAction =
  | { type: 'AUTH_START' }
  | { type: 'AUTH_SUCCESS'; payload: { user: UserInfo; organization: OrganizationInfo; accessToken: string; refreshToken: string } }
  | { type: 'AUTH_FAILURE'; payload: string }
  | { type: 'AUTH_LOGOUT' }
  | { type: 'AUTH_LOGOUT_REDIRECT' }
  | { type: 'AUTH_CLEAR_ERROR' }
  | { type: 'AUTH_SET_LOADING'; payload: boolean }
  | { type: 'AUTH_UPDATE_USER'; payload: UserInfo };

// Reducer
function authReducer(state: AuthState, action: AuthAction): AuthState {
  switch (action.type) {
    case 'AUTH_START':
      return {
        ...state,
        isLoading: true,
        error: null,
      };
    case 'AUTH_SUCCESS':
      return {
        ...state,
        user: action.payload.user,
        organization: action.payload.organization,
        accessToken: action.payload.accessToken,
        refreshToken: action.payload.refreshToken,
        isAuthenticated: true,
        isLoading: false,
        error: null,
      };
    case 'AUTH_FAILURE':
      return {
        ...state,
        user: null,
        organization: null,
        accessToken: null,
        refreshToken: null,
        isAuthenticated: false,
        isLoading: false,
        error: action.payload,
      };
    case 'AUTH_LOGOUT':
      return {
        ...state,
        user: null,
        organization: null,
        accessToken: null,
        refreshToken: null,
        isAuthenticated: false,
        isLoading: false,
        error: null,
      };
    case 'AUTH_LOGOUT_REDIRECT':
      // isLoading reste vrai jusqu'au rechargement complet : les gardes de route
      // n'ajoutent pas leur propre redirection, qui annulerait celle de logout().
      return {
        ...initialState,
        isLoading: true,
      };
    case 'AUTH_CLEAR_ERROR':
      return {
        ...state,
        error: null,
      };
    case 'AUTH_SET_LOADING':
      return {
        ...state,
        isLoading: action.payload,
      };
    case 'AUTH_UPDATE_USER':
      return {
        ...state,
        user: action.payload,
      };
    default:
      return state;
  }
}

// Créer le contexte
const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Hook pour utiliser le contexte
export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

/** The refusals of the API that people meet, in their language. Any other message is shown as it is. */
function refusalText(response: any): string {
  const message = response.data?.message || response.data?.error;
  switch (message) {
    case 'Invalid credentials': return t('auth.identifiantsIncorrects');
    case 'Account is locked out': return t('auth.compteVerrouille');
    case 'An account already exists with this email address': return t('auth.compteExistant');
  }
  if (response.status === 429) return t('auth.tropTentatives');
  // Without a message, or when the server failed, the details are for the console: they mean nothing to the user
  return message && !(response.status >= 500) ? message : t('auth.demandeNonTraitee');
}

// Provider component
interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [state, dispatch] = useReducer(authReducer, initialState);
  const initTimeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Initialiser l'authentification au chargement
  useEffect(() => {
    let isMounted = true;
    const timeoutId = setTimeout(() => {
      if (isMounted) {
        console.warn('Auth initialization timeout - setting isLoading to false');
        dispatch({ type: 'AUTH_SET_LOADING', payload: false });
      }
    }, 5000); // 5 secondes max
    initTimeoutRef.current = timeoutId;

    const initializeAuth = async () => {
      try {
        // Vérifier si on est côté client
        if (typeof window === 'undefined') {
          if (isMounted) {
            dispatch({ type: 'AUTH_SET_LOADING', payload: false });
          }
          return;
        }

        const accessToken = tokenUtils.getAccessToken();
        const user = tokenUtils.getUser();
        const organization = tokenUtils.getOrganization();

        if (user && organization) {
          if (accessToken && !tokenUtils.isTokenExpired()) {
            if (isMounted) {
              dispatch({
                type: 'AUTH_SUCCESS',
                payload: {
                  user,
                  organization,
                  accessToken,
                  refreshToken: '',
                },
              });
            }
          } else {
            try {
              const refreshPromise = authApi.refreshToken();
              const timeoutPromise = new Promise((_, reject) => 
                setTimeout(() => reject(new Error('Timeout')), 2000)
              );
              
              const refreshResponse = await Promise.race([refreshPromise, timeoutPromise]) as any;
              
              if (isMounted) {
                tokenUtils.saveTokens({
                  accessToken: refreshResponse.accessToken,
                  refreshToken: refreshResponse.refreshToken,
                  expiresAt: refreshResponse.expiresAt,
                  user,
                  organization,
                });

                dispatch({
                  type: 'AUTH_SUCCESS',
                  payload: {
                    user,
                    organization,
                    accessToken: refreshResponse.accessToken,
                    refreshToken: '',
                  },
                });
              }
            } catch (error) {
              console.warn('Erreur lors du refresh du token:', error);
              if (hasNoResponse(error)) {
                // Page en cours de fermeture ou réseau coupé : la session est conservée.
                // Si la page reste ouverte, le délai de 5 secondes met fin au chargement.
                return;
              }
              if (isMounted) {
                tokenUtils.clearTokens();
                dispatch({ type: 'AUTH_LOGOUT' });
              }
            }
          }
        } else {
          if (isMounted) {
            dispatch({ type: 'AUTH_SET_LOADING', payload: false });
          }
        }
      } catch (error) {
        console.error('Auth initialization error:', error);
        if (isMounted) {
          dispatch({ type: 'AUTH_SET_LOADING', payload: false });
        }
      }
    };

    // Délai pour éviter les problèmes d'hydratation
    const timer = setTimeout(initializeAuth, 100);
    
    return () => {
      isMounted = false;
      clearTimeout(timer);
      clearTimeout(timeoutId);
    };
  }, []);

  // Fonction de connexion
  const login = async (credentials: LoginRequest) => {
    try {
      dispatch({ type: 'AUTH_START' });
      
      // Mode démonstration - simulation de la connexion
      const isDemoMode = false; // Mode démo désactivé - utilise l'API réelle
      
      if (isDemoMode) {
        // Simulation d'une connexion réussie
        await new Promise(resolve => setTimeout(resolve, 1000)); // Simuler le délai réseau
        
        const mockResponse = {
          accessToken: 'demo-access-token-' + Date.now(),
          refreshToken: 'demo-refresh-token-' + Date.now(),
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          user: {
            id: 'demo-user-' + Date.now(),
            firstName: t('auth.utilisateur'),
            lastName: 'Démo',
            email: credentials.email,
            fullName: 'Utilisateur Démo',
            jobTitle: 'Utilisateur démo',
            roles: ['admin']
          },
          organization: {
            id: 'demo-org-' + Date.now(),
            name: 'Organisation Démo',
            domain: 'demo-org',
            description: 'Organisation de démonstration'
          }
        };
        
        tokenUtils.saveTokens(mockResponse);
        
        dispatch({
          type: 'AUTH_SUCCESS',
          payload: {
            user: mockResponse.user,
            organization: mockResponse.organization,
            accessToken: mockResponse.accessToken,
            refreshToken: '',
          },
        });

        console.log('Connexion en mode démo réussie !');
        return;
      }
      
      // Mode normal - appel API réel
      const response = await authApi.login(credentials);
      tokenUtils.saveTokens(response);
      
      dispatch({
        type: 'AUTH_SUCCESS',
        payload: {
          user: response.user,
          organization: response.organization,
          accessToken: response.accessToken,
          refreshToken: '',
        },
      });

      console.log('Connexion réussie !');
    } catch (error: any) {
      let errorMessage = t('auth.erreurConnexion');
      if (error.response) {
        errorMessage = refusalText(error.response);
      } else if (error.code === 'ERR_NETWORK' || error.message === 'Network Error') {
        errorMessage = t('auth.serveurInjoignable');
      } else if (error.message) {
        errorMessage = error.message;
      }
      dispatch({ type: 'AUTH_FAILURE', payload: errorMessage });
      console.error('Login error:', errorMessage, error);
      throw error;
    }
  };

  // Fonction d'inscription
  const register = async (data: RegisterRequest) => {
    try {
      dispatch({ type: 'AUTH_START' });
      
      const response = await authApi.register(data);
      tokenUtils.saveTokens(response);
      
      dispatch({
        type: 'AUTH_SUCCESS',
        payload: {
          user: response.user,
          organization: response.organization,
          accessToken: response.accessToken,
          refreshToken: '',
        },
      });

      console.log('Inscription réussie !');
    } catch (error: any) {
      // Extraire le message d'erreur du backend
      let errorMessage = t('auth.erreurInscription');
      
      if (error.response) {
        // Erreur HTTP avec réponse
        errorMessage = refusalText(error.response);
      } else if (error.code === 'ERR_NETWORK' || error.message === 'Network Error') {
        errorMessage = t('auth.serveurInjoignable');
      } else if (error.message) {
        errorMessage = error.message;
      }
      
      dispatch({ type: 'AUTH_FAILURE', payload: errorMessage });
      console.error('Registration error:', errorMessage, error);
      throw error;
    }
  };

  // Fonction d'inscription via invitation
  const registerWithInvitation = async (data: RegisterWithInvitationRequest) => {
    try {
      dispatch({ type: 'AUTH_START' });
      
      const response = await authApi.registerWithInvitation(data);
      tokenUtils.saveTokens(response);
      
      dispatch({
        type: 'AUTH_SUCCESS',
        payload: {
          user: response.user,
          organization: response.organization,
          accessToken: response.accessToken,
          refreshToken: '',
        },
      });

      console.log('Inscription via invitation réussie !');
    } catch (error: any) {
      // Extraire le message d'erreur du backend
      let errorMessage = t('auth.erreurInscriptionViaInvitation');
      
      if (error.response) {
        // Erreur HTTP avec réponse
        errorMessage = refusalText(error.response);
      } else if (error.code === 'ERR_NETWORK' || error.message === 'Network Error') {
        errorMessage = t('auth.serveurInjoignable');
      } else if (error.message) {
        errorMessage = error.message;
      }
      
      dispatch({ type: 'AUTH_FAILURE', payload: errorMessage });
      console.error('Registration with invitation error:', errorMessage, error);
      throw error;
    }
  };

  // Fonction de déconnexion
  const logout = async () => {
    try {
      await authApi.logout();
    } catch (error) {
      console.warn('Logout error:', error);
    } finally {
      tokenUtils.clearTokens();
      clearTimeout(initTimeoutRef.current); // Il remettrait isLoading à false pendant la redirection
      dispatch({ type: 'AUTH_LOGOUT_REDIRECT' });
      console.log('Déconnexion réussie');
      // Seule redirection de la déconnexion. Le rechargement complet vide aussi le cache React Query.
      window.location.href = '/login';
    }
  };

  // Fonction de rafraîchissement du token
  const refreshAuth = async () => {
    try {
      const response = await authApi.refreshToken();
      const user = tokenUtils.getUser();
      const organization = tokenUtils.getOrganization();

      if (user && organization) {
        tokenUtils.saveTokens({
          accessToken: response.accessToken,
          refreshToken: response.refreshToken,
          expiresAt: response.expiresAt,
          user,
          organization,
        });

        dispatch({
          type: 'AUTH_SUCCESS',
          payload: {
            user,
            organization,
            accessToken: response.accessToken,
            refreshToken: '',
          },
        });
      }
    } catch (error) {
      console.error('Token refresh failed:', error);
      tokenUtils.clearTokens();
      dispatch({ type: 'AUTH_LOGOUT' });
    }
  };

  // Fonction pour effacer les erreurs
  const clearError = () => {
    dispatch({ type: 'AUTH_CLEAR_ERROR' });
  };

  const updateUserInfo = (updatedUser: UserInfo) => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('user', JSON.stringify(updatedUser));
    }

    dispatch({ type: 'AUTH_UPDATE_USER', payload: updatedUser });
  };

  const value: AuthContextType = {
    ...state,
    login,
    register,
    registerWithInvitation,
    logout,
    refreshAuth,
    clearError,
    updateUser: updateUserInfo,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}
