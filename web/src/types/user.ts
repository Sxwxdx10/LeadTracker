import { t } from '@/lib/i18nScreens';

// Types pour la gestion des utilisateurs

export interface User {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber?: string;
  jobTitle?: string;
  isActive: boolean;
  lastLoginAt?: string;
  identityUserId?: string;
  organizationId: string;
  createdAt: string;
  updatedAt: string;
  fullName: string;
  roles: string[];
}

export interface CreateUserDto {
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber?: string;
  jobTitle?: string;
  roles: string[];
}

export interface UpdateUserDto {
  firstName?: string;
  lastName?: string;
  email?: string;
  phoneNumber?: string;
  jobTitle?: string;
  isActive?: boolean;
  roles?: string[];
}

export interface UpdateProfileDto {
  firstName?: string;
  lastName?: string;
  email?: string;
  jobTitle?: string;
}

export interface InviteUserDto {
  firstName: string;
  lastName: string;
  email: string;
  jobTitle?: string;
  role: string;
  message?: string;
}

export interface UserInvitation {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  jobTitle?: string;
  role: string;
  invitationToken: string;
  expiresAt: string;
  isExpired: boolean;
}

export interface UserQueryParams {
  page?: number;
  pageSize?: number;
  searchTerm?: string;
  isActive?: boolean;
  role?: string;
  sortBy?: string;
  sortDirection?: 'asc' | 'desc';
}

export interface PaginatedUsersResponse {
  data: User[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface UserStats {
  totalUsers: number;
  activeUsers: number;
  inactiveUsers: number;
  pendingInvitations: number;
}

export interface Role {
  id: string;
  name: string;
  displayName: string;
  description?: string;
  permissions: string[];
}

export const USER_ROLES = {
  ADMIN: 'admin',
  MANAGER: 'manager',
  SALES_REP: 'sales_rep',
  VIEWER: 'viewer'
} as const;

export const ROLE_DISPLAY_NAMES = {
  get [USER_ROLES.ADMIN]() { return t('common.administrateur'); },
  get [USER_ROLES.MANAGER]() { return t('users.roleManager'); },
  get [USER_ROLES.SALES_REP]() { return t('users.roleCommercial'); },
  get [USER_ROLES.VIEWER]() { return t('users.roleLectureSeule'); }
};

export type UserRole = typeof USER_ROLES[keyof typeof USER_ROLES];
