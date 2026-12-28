import api from './api';

export interface ImportPreview {
  totalRows: number;
  validRows: number;
  /** Lignes valides déjà connues, par leur courriel ou par leur téléphone et leur nom : l'import les ignore */
  duplicateRows: number;
  /** The first rows, and the skipped rows wherever they are in the file */
  previewRows: ImportRow[];
  errors: string[];
  warnings: string[];
  columns: ImportColumn[];
  /** How dates such as 03/04/2027 were read. Null when there are none. */
  dayFirst?: boolean | null;
  dayFirstIsAGuess: boolean;
  /** Some dates can only be read day first, and others only month first */
  datesDisagree: boolean;
  /** Leads to create whose next step would already be late */
  pastDates: number;
}

export type ImportField =
  | 'fullname' | 'firstname' | 'lastname' | 'company' | 'email' | 'phonenumber' | 'jobtitle'
  | 'estimatedvalue' | 'probability' | 'source' | 'notes' | 'nextstepdate';

export interface ImportColumn {
  name: string;
  /** Null when the column is not imported */
  field?: ImportField | null;
  sample?: string | null;
}

/** Why a row can't be imported */
export interface ImportProblem {
  code: 'contactRequired' | 'nameRequired' | 'emailInvalid' | 'amountInvalid' | 'probabilityInvalid' | 'dateInvalid' | 'tooLong';
  column?: string | null;
  value?: string | null;
  maxLength?: number | null;
}

export interface ImportNextStep {
  /** {lead} is replaced by the name of the lead */
  title: string;
  type: string;
  /** For the leads whose row has no date of its own */
  dueDate?: string;
  assignedUserId?: string;
  timeZone?: string;
}

/** What the user chooses before an import, whatever the file comes from */
export interface ImportChoices {
  /** The field each column fills. Empty: the server finds them. */
  columnMapping: Record<string, ImportField | ''>;
  skipFirstRow: boolean;
  skipDuplicates: boolean;
  dayFirst?: boolean;
  nextStep?: ImportNextStep;
}

export interface ImportRow {
  rowNumber: number;
  firstName?: string;
  lastName?: string;
  email?: string;
  phoneNumber?: string;
  company?: string;
  jobTitle?: string;
  estimatedValue?: number;
  probability?: number;
  source?: string;
  notes?: string;
  isValid: boolean;
  validationErrors: string[];
  /** Such as 2027-01-31 */
  nextStepDate?: string | null;
  problems: ImportProblem[];
  isDuplicate: boolean;
  /** The row it repeats. Null when it repeats a lead. */
  duplicateOfRow?: number | null;
}

export interface ImportResult {
  importId: string;
  totalProcessed: number;
  successCount: number;
  errorCount: number;
  duplicateCount: number;
  skippedCount: number;
  nextStepCount: number;
  errors: ImportError[];
  createdLeadIds: string[];
  importedAt: string;
}

export interface ImportError {
  rowNumber: number;
  error: string;
  rowData: Record<string, string>;
}

export interface CsvMapping {
  columnMapping: Record<string, string>;
  skipFirstRow: boolean;
  /** Sans séparateur, le serveur le trouve dans le fichier */
  delimiter?: string;
  defaultStageId?: string;
  skipDuplicates: boolean;
  dayFirst?: boolean;
  nextStep?: ImportNextStep;
}

export interface SheetMapping {
  sheetUrl: string;
  sheetName?: string;
  range?: string;
  columnMapping: Record<string, string>;
  skipFirstRow: boolean;
  defaultStageId?: string;
  skipDuplicates: boolean;
  dayFirst?: boolean;
  nextStep?: ImportNextStep;
}

export interface ExtractedLead {
  firstName?: string;
  lastName?: string;
  email?: string;
  phoneNumber?: string;
  company?: string;
  jobTitle?: string;
  address?: string;
  website?: string;
  confidence: number;
  rawText?: string;
  fieldConfidence: Record<string, number>;
}

export interface ImportHistory {
  id: string;
  fileName: string;
  source: string;
  status: string;
  totalRows: number;
  successCount: number;
  errorCount: number;
  duplicateCount: number;
  errorDetails?: string;
  importedByUserId: string;
  importedByUserName?: string;
  importedAt: string;
  duration: string;
}

export const leadImportApi = {
  /**
   * Preview an Excel or CSV import
   */
  previewCsv: async (file: File, mapping?: CsvMapping, delimiter?: string, skipFirstRow: boolean = true): Promise<ImportPreview> => {
    const formData = new FormData();
    formData.append('file', file);
    if (delimiter) {
      formData.append('delimiter', delimiter);
    }
    formData.append('skipFirstRow', skipFirstRow.toString());
    
    if (mapping) {
      formData.append('mappingJson', JSON.stringify(mapping));
    }

    const response = await api.post<ImportPreview>('/api/lead-import/csv/preview', formData, {
      headers: { 'Content-Type': 'multipart/form-data' } });
    return response.data;
  },

  /**
   * Import from an Excel or CSV file
   */
  importCsv: async (file: File, mapping?: CsvMapping): Promise<ImportResult> => {
    const formData = new FormData();
    formData.append('file', file);
    
    if (mapping) {
      formData.append('mappingJson', JSON.stringify(mapping));
    }

    const response = await api.post<ImportResult>('/api/lead-import/csv', formData, {
      headers: { 'Content-Type': 'multipart/form-data' } });
    return response.data;
  },

  /**
   * Preview Google Sheets import
   */
  previewGoogleSheets: async (sheetUrl: string, mapping: SheetMapping): Promise<ImportPreview> => { const response = await api.post<ImportPreview>('/api/lead-import/google-sheets/preview', {
      sheetUrl, mapping });
    return response.data;
  },

  /**
   * Import from Google Sheets
   */
  importGoogleSheets: async (sheetUrl: string, mapping: SheetMapping): Promise<ImportResult> => {
    const response = await api.post<ImportResult>('/api/lead-import/google-sheets', {
      sheetUrl,
      mapping,
      previewOnly: false,
    });
    return response.data;
  },

  /**
   * Extract lead from screenshot (server-side - not implemented)
   */
  extractFromScreenshot: async (file: File): Promise<ExtractedLead> => {
    const formData = new FormData();
    formData.append('file', file);

    const response = await api.post<ExtractedLead>('/api/lead-import/screenshot/extract', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      } });
    return response.data;
  },

  /**
   * Batch create leads
   */
  batchCreateLeads: async (leads: any[], skipDuplicates: boolean = true, defaultStageId?: string): Promise<ImportResult> => { const response = await api.post<ImportResult>('/api/lead-import/batch', {
      leads, skipDuplicates, defaultStageId });
    return response.data;
  },

  /**
   * Get import history
   */
  getImportHistory: async (page: number = 1, pageSize: number = 20): Promise<ImportHistory[]> => { const response = await api.get<ImportHistory[]>('/api/lead-import/history', {
      params: { page, pageSize } });
    return response.data;
  },

  /**
   * Get import history by ID
   */
  getImportHistoryById: async (id: string): Promise<ImportHistory> => { const response = await api.get<ImportHistory>(`/api/lead-import/history/${id }`);
    return response.data;
  } };

