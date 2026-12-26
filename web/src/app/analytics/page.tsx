'use client';

import React, { useState } from 'react';
import { formatAmount } from '@/lib/utils';
import { ChartBarIcon, ArrowTrendingUpIcon, UserGroupIcon, CalendarIcon, ArrowDownTrayIcon } from '@heroicons/react/24/outline';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { LineChart, Line, AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { useAnalytics } from '@/hooks/useAnalytics';
import { AnalyticsQueryParams } from '@/types/analytics';
import { getLocale, t } from '@/lib/i18nScreens';

export default function AnalyticsPage() {
  const [selectedPeriod, setSelectedPeriod] = useState<'7d' | '30d' | '90d' | '1y' | 'custom'>('30d');
  const [selectedView, setSelectedView] = useState('funnel');
  const [selectedUser, setSelectedUser] = useState('all');

  const query: AnalyticsQueryParams = {
    period: selectedPeriod,
    ...(selectedUser !== 'all' && { userId: selectedUser }),
  };

  const { data: analyticsData, loading, error } = useAnalytics(query);

  // Extract data from API response or use empty arrays
  const conversionFunnelData = analyticsData?.conversionFunnel || [];
  const sourceAnalysisData = analyticsData?.sourceAnalysis || [];
  const userPerformanceData = analyticsData?.userPerformance || [];
  const temporalTrendData = analyticsData?.temporalTrends || [];
  const globalMetrics = analyticsData?.globalMetrics || {
    totalLeads: 0,
    totalConversions: 0,
    totalRevenue: 0,
    avgConversionRate: 0,
  };

  const formatCurrency = (value: number) => {
    return formatAmount(value, 0);
  };

  const handleExportAnalytics = (format: 'pdf' | 'excel' | 'csv') => {
    alert(t('analytics.exportImplementeAnalyticsExportesFormat', { toUpperCase: format.toUpperCase(), toUpperCase2: format.toUpperCase() }));
  };

  const periodOptions = [
    { value: '7d', label: t('analytics.joursDerniers', { days: 7 }) },
    { value: '30d', label: t('analytics.joursDerniers', { days: 30 }) },
    { value: '90d', label: t('analytics.moisDerniers', { months: 3 }) },
    { value: '1y', label: t('analytics.moisDerniers', { months: 12 }) },
    { value: 'custom', label: t('analytics.periodePersonnalisee') }
  ];

  const viewOptions = [
    { value: 'funnel', label: t('analytics.funnelConversion') },
    { value: 'sources', label: t('analytics.analyseSources') },
    { value: 'users', label: t('analytics.performanceUtilisateurs') },
    { value: 'trends', label: t('analytics.tendancesTemporelles') }
  ];

  const userOptions = [
    { value: 'all', label: t('analytics.tousUtilisateurs') },
    ...userPerformanceData.map(user => ({
      value: user.userId,
      label: user.userName
    }))
  ];

  return (
    <div className="min-h-screen bg-gray-50">

      {/* Page Header with Title, Description, Filters and Export */}
      <div className="bg-white shadow-sm border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold text-gray-900">{t('analytics.analyticsAvances')}</h1>
              <p className="text-sm text-gray-600 mt-1">
                {t('analytics.analysezProfondeurPerformancesOptimisezStrategie')}
              </p>
            </div>
            
            <div className="flex flex-wrap items-center gap-4">
              {/* Filtres de période */}
              <div className="flex items-center space-x-2">
                <CalendarIcon className="h-4 w-4 text-gray-500" />
                <select
                  value={selectedPeriod}
                  onChange={(e) => setSelectedPeriod(e.target.value as any)}
                  className="h-10 px-3 py-2 border border-gray-200 rounded-md bg-white text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 cursor-pointer"
                >
                  {periodOptions.map(option => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Filtre utilisateur */}
              <div className="flex items-center space-x-2">
                <UserGroupIcon className="h-4 w-4 text-gray-500" />
                <select
                  value={selectedUser}
                  onChange={(e) => setSelectedUser(e.target.value)}
                  className="h-10 px-3 py-2 border border-gray-200 rounded-md bg-white text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 cursor-pointer"
                >
                  {userOptions.map(option => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Actions d'export */}
              <div className="flex items-center space-x-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleExportAnalytics('pdf')}
                  className="flex items-center gap-2"
                >
                  <ArrowDownTrayIcon className="h-4 w-4" />
                  {t('analytics.pdf')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleExportAnalytics('excel')}
                  className="flex items-center gap-2"
                >
                  <ArrowDownTrayIcon className="h-4 w-4" />
                  {t('analytics.excel')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleExportAnalytics('csv')}
                  className="flex items-center gap-2"
                >
                  <ArrowDownTrayIcon className="h-4 w-4" />
                  {t('common.csv')}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Loading state */}
        {loading && (
          <div className="bg-white rounded-lg shadow-sm p-8 mb-8">
            <div className="flex items-center justify-center">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand-500"></div>
              <span className="ml-4 text-gray-600">{t('analytics.chargementDonneesAnalytics')}</span>
            </div>
          </div>
        )}

        {/* Error state */}
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-6 mb-8">
            <div className="flex">
              <div className="flex-shrink-0">
                <span className="text-red-500 text-xl">⚠️</span>
              </div>
              <div className="ml-3">
                <h3 className="text-lg font-medium text-red-800">{t('common.error')}</h3>
                <p className="text-sm text-red-700 mt-1">{error}</p>
              </div>
            </div>
          </div>
        )}

        {/* Métriques globales */}
        {!loading && !error && (
          <>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          <div className="bg-white overflow-hidden shadow-sm rounded-lg">
            <div className="p-6">
              <div className="flex items-center">
                <div className="flex-shrink-0">
                  <div className="w-8 h-8 bg-brand-500 rounded-md flex items-center justify-center">
                    <ChartBarIcon className="h-4 w-4 text-white" />
                  </div>
                </div>
                <div className="ml-5 w-0 flex-1">
                  <dl>
                    <dt className="text-sm font-medium text-gray-500 truncate">
                      {t('analytics.totalLeads')}
                    </dt>
                    <dd className="text-lg font-medium text-gray-900">
                      {globalMetrics.totalLeads}
                    </dd>
                  </dl>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white overflow-hidden shadow-sm rounded-lg">
            <div className="p-6">
              <div className="flex items-center">
                <div className="flex-shrink-0">
                  <div className="w-8 h-8 bg-green-500 rounded-md flex items-center justify-center">
                    <span className="text-white text-sm font-medium">✓</span>
                  </div>
                </div>
                <div className="ml-5 w-0 flex-1">
                  <dl>
                    <dt className="text-sm font-medium text-gray-500 truncate">
                      {t('analytics.tauxConversionMoyen')}
                    </dt>
                    <dd className="text-lg font-medium text-gray-900">
                      {globalMetrics.avgConversionRate.toFixed(1)}%
                    </dd>
                  </dl>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white overflow-hidden shadow-sm rounded-lg">
            <div className="p-6">
              <div className="flex items-center">
                <div className="flex-shrink-0">
                  <div className="w-8 h-8 bg-yellow-500 rounded-md flex items-center justify-center">
                    <span className="text-white text-sm font-medium">$</span>
                  </div>
                </div>
                <div className="ml-5 w-0 flex-1">
                  <dl>
                    <dt className="text-sm font-medium text-gray-500 truncate">
                      {t('analytics.revenusTotaux')}
                    </dt>
                    <dd className="text-lg font-medium text-gray-900">
                      {formatCurrency(globalMetrics.totalRevenue)}
                    </dd>
                  </dl>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white overflow-hidden shadow-sm rounded-lg">
            <div className="p-6">
              <div className="flex items-center">
                <div className="flex-shrink-0">
                  <div className="w-8 h-8 bg-purple-500 rounded-md flex items-center justify-center">
                    <ArrowTrendingUpIcon className="h-4 w-4 text-white" />
                  </div>
                </div>
                <div className="ml-5 w-0 flex-1">
                  <dl>
                    <dt className="text-sm font-medium text-gray-500 truncate">
                      {t('analytics.conversionsTotales')}
                    </dt>
                    <dd className="text-lg font-medium text-gray-900">
                      {globalMetrics.totalConversions}
                    </dd>
                  </dl>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Onglets de navigation */}
        <div className="mb-8">
          <Tabs
            value={selectedView}
            onValueChange={setSelectedView}
            defaultValue="funnel"
            className="border-b border-gray-200"
          >
            <TabsList className="grid w-full grid-cols-4">
              {viewOptions.map((option) => (
                <TabsTrigger key={option.value} value={option.value}>
                  {option.label}
                </TabsTrigger>
              ))}
            </TabsList>
            
            {/* Contenu des analytics */}
            <div className="space-y-8">
              <TabsContent value="funnel">
                <div className="space-y-8">
                  {/* Funnel de conversion */}
                  <div className="bg-white rounded-lg shadow-sm p-6">
                    <h3 className="text-lg font-medium text-gray-900 mb-4">
                      {t('analytics.funnelConversionDetaille')}
                    </h3>
                    <div className="h-80">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart 
                          data={conversionFunnelData} 
                          layout="vertical"
                          margin={{ top: 20, right: 30, left: 20, bottom: 5 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" />
                          <XAxis type="number" allowDecimals={false} />
                          <YAxis dataKey="stage" type="category" width={100} />
                          <Tooltip 
                            formatter={(value: number, name: string, props: any) => [
                              t('analytics.personnes', { value, percentage: props.payload.percentage }),
                              t('analytics.nombre')
                            ]}
                          />
                          <Bar dataKey="value" fill="#3B82F6" />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  {/* Tableau détaillé du funnel */}
                  <div className="bg-white rounded-lg shadow-sm p-6">
                    <h3 className="text-lg font-medium text-gray-900 mb-4">
                      {t('analytics.detailFunnelConversion')}
                    </h3>
                    <div className="overflow-x-auto">
                      <table className="min-w-full divide-y divide-gray-200">
                        <thead className="bg-gray-50">
                          <tr>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                              {t('common.etape')}
                            </th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                              {t('analytics.nombre')}
                            </th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                              {t('analytics.pourcentage')}
                            </th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                              {t('analytics.tauxConversion')}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-gray-200">
                          {conversionFunnelData.map((step, index) => {
                            const previousValue = conversionFunnelData[index - 1]?.value;
                            const conversionRate = previousValue ? `${((step.value / previousValue) * 100).toFixed(1)}%` : '-';
                            
                            return (
                              <tr key={step.stage}>
                                <td className="px-6 py-4 whitespace-nowrap">
                                  <div className="flex items-center">
                                    <div 
                                      className="w-4 h-4 rounded mr-3" 
                                      style={{ backgroundColor: step.color }}
                                    ></div>
                                    <span className="text-sm font-medium text-gray-900">
                                      {step.stage}
                                    </span>
                                  </div>
                                </td>
                                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                  {step.value.toLocaleString(getLocale())}
                                </td>
                                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                  {step.percentage}%
                                </td>
                                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                  {index === 0 ? '100%' : conversionRate}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="sources">
                <div className="space-y-8">
                  {/* Graphique des sources */}
                  <div className="bg-white rounded-lg shadow-sm p-6">
                    <h3 className="text-lg font-medium text-gray-900 mb-4">
                      {t('analytics.performanceSourceLeads')}
                    </h3>
                    <div className="h-80">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={sourceAnalysisData}>
                          <CartesianGrid strokeDasharray="3 3" />
                          <XAxis dataKey="source" />
                          <YAxis yAxisId="left" />
                          <YAxis yAxisId="right" orientation="right" />
                          <Tooltip 
                            formatter={(value, name) => [
                              name === 'revenue' ? formatCurrency(Number(value)) : value,
                              name === 'leads' ? t('common.leads') : name === 'conversions' ? t('analytics.conversions') : t('analytics.revenus')
                            ]}
                          />
                          <Legend />
                          <Bar yAxisId="left" dataKey="leads" fill="#3B82F6" name={t('common.leads')} />
                          <Bar yAxisId="left" dataKey="conversions" fill="#10B981" name={t('analytics.conversions')} />
                          <Line
                            yAxisId="right"
                            type="monotone"
                            dataKey="conversionRate"
                            stroke="#8B5CF6"
                            strokeWidth={3}
                            name={t('analytics.tauxConversion2')}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  {/* Graphique en secteurs des revenus par source */}
                  <div className="bg-white rounded-lg shadow-sm p-6">
                    <h3 className="text-lg font-medium text-gray-900 mb-4">
                      {t('analytics.repartitionRevenusSource')}
                    </h3>
                    <div className="h-80">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={sourceAnalysisData}
                            cx="50%"
                            cy="50%"
                            labelLine={true}
                            label={({ source, conversionRate, percent }) => {
                              // Only hide labels for very small segments (< 0.5%) to avoid clutter
                              if (percent < 0.005) return null;
                              return `${source}: ${conversionRate}%`;
                            }}
                            outerRadius={70}
                            fill="#8884d8"
                            dataKey="revenue"
                          >
                            {sourceAnalysisData.map((entry, index) => (
                              <Cell key={`cell-${index}`} fill={entry.color} />
                            ))}
                          </Pie>
                          <Tooltip formatter={(value) => [formatCurrency(Number(value)), t('analytics.revenus')]} />
                          <Legend />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  {/* Tableau détaillé des sources */}
                  <div className="bg-white rounded-lg shadow-sm p-6">
                    <h3 className="text-lg font-medium text-gray-900 mb-4">
                      {t('analytics.analyseDetailleeSources')}
                    </h3>
                    <div className="overflow-x-auto">
                      <table className="min-w-full divide-y divide-gray-200">
                        <thead className="bg-gray-50">
                          <tr>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                              {t('common.source')}
                            </th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                              {t('common.leads')}
                            </th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                              {t('analytics.conversions')}
                            </th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                              {t('analytics.tauxConversion')}
                            </th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                              {t('analytics.revenus')}
                            </th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                              {t('analytics.revenusLead')}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-gray-200">
                          {sourceAnalysisData.map((source) => (
                            <tr key={source.source}>
                              <td className="px-6 py-4 whitespace-nowrap">
                                <div className="flex items-center">
                                  <div 
                                    className="w-4 h-4 rounded mr-3" 
                                    style={{ backgroundColor: source.color }}
                                  ></div>
                                  <span className="text-sm font-medium text-gray-900">
                                    {source.source}
                                  </span>
                                </div>
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                {source.leads}
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                {source.conversions}
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                <Badge 
                                  variant="default" 
                                  className={
                                    source.conversionRate > 30 
                                      ? "bg-green-100 text-green-800" 
                                      : source.conversionRate > 20 
                                        ? "bg-yellow-100 text-yellow-800" 
                                        : "bg-red-100 text-red-800"
                                  }
                                >
                                  {source.conversionRate}%
                                </Badge>
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                {formatCurrency(source.revenue)}
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                {formatCurrency(source.leads > 0 ? source.revenue / source.leads : 0)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="users">
                <div className="space-y-8">
                  {/* Graphique de performance des utilisateurs */}
                  <div className="bg-white rounded-lg shadow-sm p-6">
                    <h3 className="text-lg font-medium text-gray-900 mb-4">
                      {t('analytics.performanceUtilisateursRevenus')}
                    </h3>
                    <div className="h-80">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={userPerformanceData}>
                          <CartesianGrid strokeDasharray="3 3" />
                          <XAxis dataKey="userName" />
                          <YAxis yAxisId="left" />
                          <YAxis yAxisId="right" orientation="right" />
                          <Tooltip 
                            formatter={(value, name) => [
                              name === 'revenue' ? formatCurrency(Number(value)) : value,
                              name === 'leads' ? t('common.leads') : name === 'conversions' ? t('analytics.conversions') : t('analytics.revenus')
                            ]}
                          />
                          <Legend />
                          <Bar yAxisId="left" dataKey="leads" fill="#3B82F6" name={t('common.leads')} />
                          <Bar yAxisId="left" dataKey="conversions" fill="#10B981" name={t('analytics.conversions')} />
                          <Line
                            yAxisId="right"
                            type="monotone"
                            dataKey="revenue"
                            stroke="#8B5CF6"
                            strokeWidth={3}
                            name={t('analytics.revenus')}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  {/* Tableau de performance des utilisateurs */}
                  <div className="bg-white rounded-lg shadow-sm p-6">
                    <h3 className="text-lg font-medium text-gray-900 mb-4">
                      {t('analytics.classementUtilisateurs')}
                    </h3>
                    <div className="overflow-x-auto">
                      <table className="min-w-full divide-y divide-gray-200">
                        <thead className="bg-gray-50">
                          <tr>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                              {t('analytics.rang')}
                            </th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                              {t('common.utilisateur')}
                            </th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                              {t('common.leads')}
                            </th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                              {t('analytics.conversions')}
                            </th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                              {t('analytics.tauxConversion')}
                            </th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                              {t('analytics.revenus')}
                            </th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                              {t('analytics.cycleVenteMoyen')}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-gray-200">
                          {userPerformanceData
                            .sort((a, b) => b.revenue - a.revenue)
                            .map((user, index) => (
                            <tr key={user.userId}>
                              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                <div className="flex items-center">
                                  {index === 0 && <span className="text-yellow-500 mr-2">🥇</span>}
                                  {index === 1 && <span className="text-gray-400 mr-2">🥈</span>}
                                  {index === 2 && <span className="text-orange-500 mr-2">🥉</span>}
                                  #{index + 1}
                                </div>
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                                {user.userName}
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                {user.leads}
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                {user.conversions}
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                <Badge 
                                  variant="default" 
                                  className={
                                    user.conversionRate > 35 
                                      ? "bg-green-100 text-green-800" 
                                      : user.conversionRate > 30 
                                        ? "bg-yellow-100 text-yellow-800" 
                                        : "bg-red-100 text-red-800"
                                  }
                                >
                                  {user.conversionRate}%
                                </Badge>
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                {formatCurrency(user.revenue)}
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                {t('analytics.jours', { avgSalesCycle: user.avgSalesCycle })}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="trends">
                <div className="space-y-8">
                  {/* Graphique des tendances temporelles */}
                  <div className="bg-white rounded-lg shadow-sm p-6">
                    <h3 className="text-lg font-medium text-gray-900 mb-4">
                      {t('analytics.tendancesTemporellesLeadsConversions')}
                    </h3>
                    <div className="h-80">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={temporalTrendData}>
                          <CartesianGrid strokeDasharray="3 3" />
                          <XAxis dataKey="period" />
                          <YAxis yAxisId="left" />
                          <YAxis yAxisId="right" orientation="right" />
                          <Tooltip 
                            formatter={(value, name) => [
                              name === 'revenue' ? formatCurrency(Number(value)) : value,
                              name === 'leads' ? t('common.leads') : name === 'conversions' ? t('analytics.conversions') : t('analytics.revenus')
                            ]}
                          />
                          <Legend />
                          <Area
                            yAxisId="left"
                            type="monotone"
                            dataKey="leads"
                            stackId="1"
                            stroke="#3B82F6"
                            fill="#3B82F6"
                            fillOpacity={0.6}
                            name={t('common.leads')}
                          />
                          <Area
                            yAxisId="left"
                            type="monotone"
                            dataKey="conversions"
                            stackId="2"
                            stroke="#10B981"
                            fill="#10B981"
                            fillOpacity={0.6}
                            name={t('analytics.conversions')}
                          />
                          <Line
                            yAxisId="right"
                            type="monotone"
                            dataKey="revenue"
                            stroke="#F59E0B"
                            strokeWidth={3}
                            name={t('analytics.revenus')}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  {/* Graphique du taux de conversion dans le temps */}
                  <div className="bg-white rounded-lg shadow-sm p-6">
                    <h3 className="text-lg font-medium text-gray-900 mb-4">
                      {t('analytics.evolutionTauxConversion')}
                    </h3>
                    <div className="h-80">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={temporalTrendData}>
                          <CartesianGrid strokeDasharray="3 3" />
                          <XAxis dataKey="period" />
                          <YAxis />
                          <Tooltip 
                            formatter={(value) => [`${value}%`, t('analytics.tauxConversion')]}
                          />
                          <Legend />
                          <Line
                            type="monotone"
                            dataKey="conversionRate"
                            stroke="#8B5CF6"
                            strokeWidth={3}
                            name={t('analytics.tauxConversion2')}
                            dot={{ fill: '#8B5CF6', strokeWidth: 2, r: 4 }}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  {/* Résumé des tendances */}
                  <div className="bg-white rounded-lg shadow-sm p-6">
                    <h3 className="text-lg font-medium text-gray-900 mb-4">
                      {t('analytics.resumeTendances')}
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                      <div className="text-center">
                        <div className="text-2xl font-bold text-brand-600">
                          {temporalTrendData.reduce((sum, item) => sum + item.leads, 0)}
                        </div>
                        <div className="text-sm text-gray-600">{t('analytics.leadsTotaux')}</div>
                      </div>
                      <div className="text-center">
                        <div className="text-2xl font-bold text-green-600">
                          {(temporalTrendData.reduce((sum, item) => sum + item.conversionRate, 0) / temporalTrendData.length).toFixed(1)}%
                        </div>
                        <div className="text-sm text-gray-600">{t('analytics.tauxConversionMoyen')}</div>
                      </div>
                      <div className="text-center">
                        <div className="text-2xl font-bold text-purple-600">
                          {formatCurrency(temporalTrendData.reduce((sum, item) => sum + item.revenue, 0))}
                        </div>
                        <div className="text-sm text-gray-600">{t('analytics.revenusTotaux')}</div>
                      </div>
                    </div>
                  </div>
                </div>
              </TabsContent>
            </div>
          </Tabs>
        </div>

        </>
        )}
      </div>
    </div>
  );
}
