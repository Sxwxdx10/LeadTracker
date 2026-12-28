/** @jest-environment node */
// jsPDF has a build for Node; its browser one is tested in e2e/analytics
import { readFileSync } from 'fs'
import path from 'path'
import { toPdf } from '@/app/analytics/exportReport'
import type { ReportTable } from '@/app/analytics/report'

const table = (rows: number): ReportTable => ({
  title: 'Équipe',
  columns: [{ label: 'Personne', kind: 'text' }, { label: 'Revenus', kind: 'amount' }],
  rows: Array.from({ length: rows }, () => ['Łukasz Nowak', 1234.5]),
})
const originalFetch = global.fetch

afterEach(() => {
  global.fetch = originalFetch
})

it('writes a PDF with a font that has every name, on as many pages as it takes', async () => {
  const font = readFileSync(path.join(process.cwd(), 'public/fonts/LiberationSans-Regular.ttf'))
  global.fetch = jest.fn(async () => new Response(new Uint8Array(font)))

  const pdf = Buffer.from(await (await toPdf(['Statistiques', 'Décembre'], [table(3), table(45), table(2)])).arrayBuffer()).toString('latin1')

  expect(global.fetch).toHaveBeenCalledWith('/fonts/LiberationSans-Regular.ttf')
  expect(pdf.startsWith('%PDF-')).toBe(true)
  expect(pdf).toContain('/BaseFont /LiberationSans')
  expect(pdf).toContain('/Count 2')
})

it('fails when the font is missing, instead of writing wrong letters', async () => {
  global.fetch = jest.fn(async () => new Response('', { status: 404 }))
  await expect(toPdf(['Statistiques', ''], [table(1)])).rejects.toThrow('404')
})
