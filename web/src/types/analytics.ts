export type AnalyticsPeriod = '7d' | '30d' | '90d' | '1y' | 'custom';

export interface AnalyticsQueryParams {
  period?: AnalyticsPeriod;
  startDate?: string;
  endDate?: string;
  userId?: string;
}

export interface ConversionFunnelData {
  stage: string;
  stageId: string;
  kind: 'open' | 'won' | 'lost' | 'unassigned';
  /** Leads in this stage now */
  value: number;
  percentage: number;
  /** Leads that got to this stage or further. Null for lost and unassigned, which are not steps. */
  reached: number | null;
  color: string;
  order: number;
}

/** Leads count on the day they were created, conversions and revenue on the day of the sale. */
export interface SalesFigures {
  leads: number;
  conversions: number;
  revenue: number;
  /** Percentage of these leads that are won by now */
  conversionRate: number;
}

export interface SourceAnalysisData extends SalesFigures {
  /** Empty for the leads without a source */
  source: string;
}

export interface UserPerformanceData extends SalesFigures {
  /** Empty for the leads assigned to nobody */
  userId: string;
  userName: string;
  avgDealSize: number;
  avgSalesCycle: number;
}

export interface TemporalTrendData extends SalesFigures {
  /** First day, as yyyy-MM-dd */
  period: string;
  unit: 'day' | 'week' | 'month';
  avgDealSize: number;
}

export interface GlobalMetrics {
  totalLeads: number;
  totalConversions: number;
  totalRevenue: number;
  avgConversionRate: number;
}

export interface AnalyticsResponse {
  /** First and last day covered, as yyyy-MM-dd */
  startDate: string;
  endDate: string;
  /** Everyone the report can be limited to */
  users: { id: string; name: string }[];
  globalMetrics: GlobalMetrics;
  conversionFunnel: ConversionFunnelData[];
  sourceAnalysis: SourceAnalysisData[];
  userPerformance: UserPerformanceData[];
  temporalTrends: TemporalTrendData[];
}
