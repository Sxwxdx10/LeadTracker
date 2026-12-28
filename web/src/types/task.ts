export type TaskType = 'Call' | 'Email' | 'Meeting' | 'Follow-up' | 'Note' | 'Document';
export type TaskStatus = 'Pending' | 'Completed' | 'Cancelled';
export type TaskPriority = 'Low' | 'Medium' | 'High' | 'Urgent';

export interface Task {
  id: string;
  title: string;
  description?: string;
  type: TaskType;
  status: TaskStatus;
  dueDate: string;
  completedAt?: string;
  priority: TaskPriority;
  notes?: string;
  durationMinutes?: number;
  leadId?: string;
  leadTitle?: string; // Lead title for display
  assignedUserId: string; // Now required
  assignedUserName?: string; // String instead of user object
  organizationId: string;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
  updatedBy?: string;
  
  // Reminder configuration
  hasReminder: boolean;
  reminderAt?: string;
  reminderMinutesBefore?: number;
  reminderSent: boolean;
  
  // Recurrence configuration
  isRecurring: boolean;
  recurrencePattern?: 'Daily' | 'Weekly' | 'Monthly' | 'Custom';
  recurrenceInterval?: number;
  recurrenceEndDate?: string;
  parentTaskId?: string;
  
  // Computed properties
  isOverdue: boolean;
  isCompleted: boolean;
  isToday: boolean;
}

export interface CreateTaskDto {
  title: string;
  description?: string;
  type: TaskType;
  dueDate: string;
  priority?: TaskPriority;
  notes?: string;
  leadId?: string;
  assignedUserId: string; // Now required
  
  // Reminder configuration
  hasReminder?: boolean;
  reminderAt?: string;
  reminderMinutesBefore?: number;
  
  // Recurrence configuration
  isRecurring?: boolean;
  recurrencePattern?: 'Daily' | 'Weekly' | 'Monthly' | 'Custom';
  recurrenceInterval?: number;
  recurrenceEndDate?: string;
}

export interface UpdateTaskDto {
  title?: string;
  description?: string;
  type?: TaskType;
  status?: TaskStatus;
  dueDate?: string;
  priority?: TaskPriority;
  notes?: string;
  durationMinutes?: number;
  completedAt?: string | undefined;
  leadId?: string;
  assignedUserId?: string;
  
  // Reminder configuration
  hasReminder?: boolean;
  reminderAt?: string;
  reminderMinutesBefore?: number;
  
  // Recurrence configuration
  isRecurring?: boolean;
  recurrencePattern?: 'Daily' | 'Weekly' | 'Monthly' | 'Custom';
  recurrenceInterval?: number;
  recurrenceEndDate?: string;
  parentTaskId?: string;
}

export interface TaskQueryParams {
  page?: number;
  pageSize?: number;
  sortBy?: string;
  sortDirection?: 'asc' | 'desc';
  searchTerm?: string;
  leadId?: string;
  assignedUserId?: string;
  status?: TaskStatus;
  type?: TaskType;
  priority?: TaskPriority;
}

export interface PaginatedTasksResponse {
  data: Task[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

// Activity types
export type ActivityType = 'Call' | 'Email' | 'Meeting' | 'Note' | 'Task';

export interface Activity {
  id: string;
  title: string;
  description?: string | null;
  type: ActivityType;
  status: 'Planned' | 'Completed' | 'Cancelled';
  scheduledAt?: string | null;
  completedAt?: string | null;
  durationMinutes?: number | null;
  outcome?: string | null;
  createdAt: string;
  userName?: string | null;
  isCompleted: boolean;
  isOverdue: boolean;
}

export interface CreateActivityDto {
  title: string;
  type: ActivityType;
  leadId: string;
  description?: string;
  scheduledAt?: string;
}

export interface CompleteActivityDto {
  outcome?: string;
  durationMinutes?: number;
}

// Comment types
export interface Comment {
  id: string;
  content: string;
  leadId?: string | null;
  userId: string;
  userName?: string | null; // String instead of user object
  createdAt: string;
  updatedAt: string;
  editedAt?: string | null;
  replies: Comment[];
}

export interface CreateCommentDto {
  content: string;
  leadId: string;
  parentCommentId?: string;
}

export interface UpdateCommentDto {
  content: string;
}

// Attachment types
export interface Attachment {
  id: string;
  originalFileName: string;
  fileSize: number;
  contentType: string;
  uploadedByUserName?: string | null; // String instead of user object
  createdAt: string;
}

export interface UploadAttachmentDto {
  file: File;
  leadId: string;
  description?: string;
}

// My Day view response
export interface MyDayTasksResponse {
  todayTasks: Task[];
  thisWeekTasks: Task[];
  overdueTasks: Task[];
  totalTodayCount: number;
  totalThisWeekCount: number;
  totalOverdueCount: number;
}
