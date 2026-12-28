import type { CreateTaskDto } from './task';

// LeadStatus aligné avec le backend (LeadStatus.cs)
// Backend enum: Open = 1, Qualified = 2, Won = 3, Lost = 4, Cancelled = 5
export type LeadStatus = 'Open' | 'Qualified' | 'InProgress' | 'Won' | 'Lost' | 'Cancelled';
export type LeadStatusOption = LeadStatus | 'Unqualified';

export interface Lead {
  id: string;
  title: string;
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber?: string;
  website?: string;
  company?: string;
  jobTitle?: string;
  estimatedValue?: number;
  probability?: number;
  expectedCloseDate?: string;
  /** Only in the lists. Nothing when no task is waiting. */
  nextTaskDueDate?: string | null;
  notes?: string;
  source?: string;
  status: LeadStatus;
  stageId: string;
  stageName?: string;
  stage?: Stage;
  assignedUserId?: string;
  assignedUserName?: string;
  organizationId: string;
  createdAt: string;
  updatedAt: string;
  /** Null until someone says the lead was contacted */
  lastContactedAt?: string | null;
}

export interface Stage {
  id: string;
  name: string;
  order: number;
  color?: string;
  organizationId: string;
  isWonStage?: boolean;
  isLostStage?: boolean;
  description?: string;
  isActive?: boolean;
}

export interface CreateLeadDto {
  title: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  phoneNumber?: string;
  website?: string;
  company?: string;
  jobTitle?: string;
  estimatedValue?: number;
  probability?: number;
  expectedCloseDate?: string;
  notes?: string;
  source?: string;
  stageId: string;
}

/** A captured lead and its next step, once the user confirmed them */
export interface CaptureLeadRequest {
  lead: CreateLeadDto;
  nextStep: Pick<CreateTaskDto, 'title' | 'type' | 'dueDate'> & { assignedUserId?: string };
}

export interface UpdateLeadDto {
  title?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  phoneNumber?: string;
  website?: string;
  company?: string;
  jobTitle?: string;
  estimatedValue?: number;
  probability?: number;
  expectedCloseDate?: string;
  notes?: string;
  source?: string;
  status?: LeadStatus;
  stageId?: string;
}

export interface SearchSuggestion {
  text: string;
  type: string; // "name", "email", "company", "notes"
  count: number;
}

export interface LeadQueryParams {
  page?: number;
  pageSize?: number;
  sortBy?: string;
  sortDirection?: 'asc' | 'desc';
  searchTerm?: string | undefined;
  stageId?: string | undefined;
  status?: string | undefined; // Changed from LeadStatus to string to match backend
  assignedUserId?: string | undefined; // Changed from ownerId to assignedUserId to match backend
  createdFrom?: string | undefined;
  createdTo?: string | undefined;
  // A lead matches a list when it has one of its values
  stageIds?: string[];
  assignedUserIds?: string[];
  statuses?: string[];
  companies?: string[];
  minValue?: number;
  maxValue?: number;
  minProbability?: number;
  maxProbability?: number;
}

export interface PaginatedLeadsResponse {
  data: Lead[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface LeadStats {
  totalLeads: number;
  openLeads: number;
  qualifiedLeads: number;
  inProgressLeads: number;
  wonLeads: number;
  lostLeads: number;
  totalValue: number;
  wonValue: number;
  potentialValue: number;
  averageDealSize: number;
  conversionRate: number;
}

// A task that would be deleted with its lead
export interface LeadTaskToDelete {
  id: string;
  title: string;
  status: string;
  dueDate: string;
  assignedUserName?: string;
}

// A lead that would move to "Non assigné" when its stage is deleted
export interface StageLeadToMove {
  id: string;
  title: string;
  fullName?: string;
  company?: string | null;
  status: string;
  assignedUserName?: string | null;
}

// What the user confirmed before deleting a stage that has leads
export interface DeleteStageConfirmation {
  confirmedLeadIds: string[];
  confirmedTwice: boolean;
}

// What the user confirmed before deleting a lead that has tasks
export interface DeleteLeadConfirmation {
  confirmedTaskIds: string[];
  confirmedTwice: boolean;
}

/** What a capture can say about a lead. The user reviews it before anything is saved. */
export type CapturedField = 'firstName' | 'lastName' | 'company' | 'jobTitle' | 'email' | 'phoneNumber' | 'website';
export type CapturedLead = Partial<Record<CapturedField, string>>;
