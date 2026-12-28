import Link from 'next/link';
import { cn } from '@/lib/utils';
import { cellsOf, formatCell, type ReportTable } from '../report';

/** All the figures of a tab. The first column can lead to the leads it counts. */
export function FiguresTable({ table, linkOf }: { table: ReportTable; linkOf?: (row: number) => { href: string; label: string } | null }) {
  return (
    // Focusable, so that the keyboard can scroll it on a phone-sized screen
    <div className="-mx-4 overflow-x-auto px-4 sm:-mx-6 sm:px-6" role="group" aria-label={table.title} tabIndex={0}>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-gray-200 text-gray-600">
            {table.columns.map(({ label, kind }) => (
              <th key={label} scope="col" className={cn('whitespace-nowrap py-2 pr-4 font-medium last:pr-0', kind === 'text' ? 'text-left' : 'text-right')}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, index) => {
            const link = linkOf?.(index);
            const [name, ...figures] = cellsOf(table, row);
            return (
              <tr key={index} className="border-b border-gray-100 last:border-0">
                <th scope="row" className="max-w-[14rem] truncate py-2.5 pr-4 text-left font-medium text-gray-900">
                  {link ? (
                    <Link href={link.href} aria-label={link.label} className="text-brand-800 hover:underline">{name?.value}</Link>
                  ) : row[0]}
                </th>
                {figures.map(({ label, kind, value }) => (
                  <td key={label} className="whitespace-nowrap py-2.5 pr-4 text-right tabular-nums text-gray-900 last:pr-0">
                    {formatCell(value, kind)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
