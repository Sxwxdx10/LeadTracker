import { downloadFile, escapeCsvField } from '@/utils/csvExport';
import { getLanguage, getLocale, t } from '@/lib/i18nScreens';
import type { AnalyticsResponse } from '@/types/analytics';
import { buildReport, cellsOf, formatCell, formatInterval, personName, type CellKind, type CellValue, type ReportTable } from './report';

export type ReportFormat = 'pdf' | 'excel' | 'csv';

const EXTENSIONS: Record<ReportFormat, string> = { pdf: 'pdf', excel: 'xlsx', csv: 'csv' };

/** Creates the file from what the page shows, and downloads it. The two libraries are only loaded here. */
export async function exportReport(report: AnalyticsResponse, userId: string | undefined, format: ReportFormat) {
  const tables = Object.values(buildReport(report)).filter((table) => table.rows.length > 0);
  const person = userId ? personName(report.users.find((user) => user.id === userId)?.name ?? '') : t('analytics.tousUtilisateurs');
  const heading = [t('analytics.titre'), `${formatInterval(report)} · ${person}`] as const;
  const create = { pdf: toPdf, excel: toExcel, csv: toCsv }[format];

  downloadFile(await create(heading, tables), `relansly-${t('analytics.titre').toLowerCase()}-${report.startDate}-${report.endDate}.${EXTENSIONS[format]}`);
}

type Heading = readonly [title: string, subtitle: string];

/** In French, Excel reads a comma as the decimal sign, so the columns are cut by semicolons. */
export function toCsv([title, subtitle]: Heading, tables: ReportTable[]): Blob {
  const french = getLanguage() === 'fr';
  const separator = french ? ';' : ',';
  const number = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 2, useGrouping: false });
  const field = (value: CellValue) => {
    if (typeof value === 'number') return number.format(value);
    const text = value ?? '';
    // A name that starts like a formula must stay a name
    return escapeCsvField(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text, separator);
  };
  const unit: Partial<Record<CellKind, string>> = { percent: ' (%)', amount: ' ($)' };
  const lines = [
    [field(title)],
    [field(subtitle)],
    ...tables.flatMap((table) => [
      [],
      [field(table.title)],
      table.columns.map((column) => field(column.label + (unit[column.kind] ?? ''))),
      ...table.rows.map((row) => row.map(field)),
    ]),
  ];

  return new Blob([`\uFEFF${lines.map((line) => line.join(separator)).join('\r\n')}\r\n`], { type: 'text/csv;charset=utf-8;' });
}

export async function toExcel([title, subtitle]: Heading, tables: ReportTable[]): Promise<Blob> {
  const { default: writeExcelFile } = await import('write-excel-file/universal-single-thread');
  const formats: Partial<Record<CellKind, string>> = { percent: '0.0%', amount: '#,##0.00 "$"', count: '#,##0', days: '0.0' };
  const cell = (value: CellValue, kind: CellKind) => {
    if (typeof value === 'number') return { value: kind === 'percent' ? value / 100 : value, type: Number, format: formats[kind] ?? '0' };
    return value === null ? null : { value, type: String };
  };

  return writeExcelFile(
    tables.map((table) => ({
      sheet: table.title,
      columns: table.columns.map((column) => ({ width: column.kind === 'text' ? 28 : Math.max(14, column.label.length + 2) })),
      data: [
        [{ value: `${title} · ${table.title}`, type: String, fontWeight: 'bold' as const, fontSize: 14 }],
        [{ value: subtitle, type: String }],
        [],
        table.columns.map(({ label, kind }) => ({ value: label, type: String, fontWeight: 'bold' as const, align: kind === 'text' ? ('left' as const) : ('right' as const) })),
        ...table.rows.map((row) => cellsOf(table, row).map(({ value, kind }) => cell(value, kind))),
      ],
    }))
  ).toBlob();
}

const PDF_FONT = 'LiberationSans';

export async function toPdf([title, subtitle]: Heading, tables: ReportTable[]): Promise<Blob> {
  const [{ jsPDF }, { default: autoTable }, font] = await Promise.all([import('jspdf'), import('jspdf-autotable'), loadPdfFont()]);
  const pdf = new jsPDF({ unit: 'pt', format: 'letter' });
  // The fonts that every PDF reader has cannot write names such as Łukasz
  pdf.addFileToVFS(`${PDF_FONT}.ttf`, font);
  pdf.addFont(`${PDF_FONT}.ttf`, PDF_FONT, 'normal');
  pdf.setFont(PDF_FONT, 'normal');
  pdf.setProperties({ title: `${title} · ${subtitle}`, creator: 'Relansly' });

  const margin = 40;
  const text = (value: string) => value.replace(/\u202f/g, '\u00a0');
  pdf.setFontSize(20).setTextColor('#064e3b').text(text(title), margin, 56);
  pdf.setFontSize(10).setTextColor('#4b5563').text(text(subtitle), margin, 74);

  let top = 104;
  for (const table of tables) {
    // The title stays with its table
    if (top > pdf.internal.pageSize.getHeight() - 110) {
      pdf.addPage();
      top = 56;
    }
    pdf.setFontSize(13).setTextColor('#111827').text(text(table.title), margin, top);
    autoTable(pdf, {
      startY: top + 8,
      margin: { left: margin, right: margin, bottom: 40 },
      theme: 'plain',
      styles: { font: PDF_FONT, fontStyle: 'normal', fontSize: 9, cellPadding: 5, textColor: '#111827', lineColor: '#e5e7eb', lineWidth: { bottom: 0.5 } },
      headStyles: { fontStyle: 'normal', textColor: '#ffffff', fillColor: '#047857' },
      head: [table.columns.map((column) => ({ content: text(column.label), styles: { halign: column.kind === 'text' ? 'left' : 'right' } }))],
      body: table.rows.map((row) =>
        cellsOf(table, row).map(({ value, kind }) => ({ content: text(formatCell(value, kind)), styles: { halign: kind === 'text' ? ('left' as const) : ('right' as const) } }))
      ),
      didDrawPage: ({ cursor }) => {
        top = (cursor?.y ?? top) + 32;
      },
    });
  }

  return pdf.output('blob');
}

async function loadPdfFont(): Promise<string> {
  const response = await fetch('/fonts/LiberationSans-Regular.ttf');
  if (!response.ok) throw new Error(`The font of the PDF could not be loaded (${response.status})`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary);
}
