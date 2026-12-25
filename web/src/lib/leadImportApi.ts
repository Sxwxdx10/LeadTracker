import api from './api';

export interface ImportPreview {
  totalRows: number;
  validRows: number;
  /** Lignes valides dont le courriel est déjà connu : l'import les ignore */
  duplicateRows: number;
  previewRows: ImportRow[];
  errors: string[];
  warnings: string[];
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
}

export interface ImportResult {
  importId: string;
  totalProcessed: number;
  successCount: number;
  errorCount: number;
  duplicateCount: number;
  skippedCount: number;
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
}

export interface SheetMapping {
  sheetUrl: string;
  sheetName?: string;
  range?: string;
  columnMapping: Record<string, string>;
  skipFirstRow: boolean;
  defaultStageId?: string;
  skipDuplicates: boolean;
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
   * Preview CSV import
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
   * Import from CSV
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

