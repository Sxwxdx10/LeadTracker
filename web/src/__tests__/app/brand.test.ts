import fs from 'fs'
import path from 'path'

jest.mock('next/font/google', () => ({ Inter: () => ({ className: 'inter' }) }))
jest.mock('@/components/providers', () => ({ Providers: () => null }))
jest.mock('@/contexts/AuthContext', () => ({ AuthProvider: () => null }))
jest.mock('@/components/ui/LazySimpleToastContainer', () => ({ LazySimpleToastContainer: () => null }))
jest.mock('@/components/ErrorBoundary', () => () => null)
jest.mock('@/components/layout/MainLayout', () => ({ MainLayout: () => null }))

const publicFolder = path.join(process.cwd(), 'public')

async function loadMetadata(allowIndexing?: string) {
  jest.resetModules()
  if (allowIndexing === undefined) delete process.env.NEXT_PUBLIC_ALLOW_INDEXING
  else process.env.NEXT_PUBLIC_ALLOW_INDEXING = allowIndexing
  return (await import('@/app/layout')).metadata
}

/** Width and height, from the header of a PNG file. */
function pngSize(file: string) {
  const image = fs.readFileSync(path.join(publicFolder, file))
  expect(image.subarray(1, 4).toString()).toBe('PNG')
  return [image.readUInt32BE(16), image.readUInt32BE(20)]
}

describe('brand', () => {
  afterEach(() => { delete process.env.NEXT_PUBLIC_ALLOW_INDEXING })

  it('presents Relansly, and nothing of the old name', async () => {
    const metadata = await loadMetadata()
    const manifest = fs.readFileSync(path.join(publicFolder, 'manifest.json'), 'utf8')

    for (const text of [JSON.stringify(metadata), manifest]) {
      expect(text).toContain('Relansly')
      expect(text).not.toMatch(/lead ?tracker/i)
    }
  })

  it('draws the same y in the header and in the browser tab', () => {
    const logo = fs.readFileSync(path.join(process.cwd(), 'src/components/ui/logo.tsx'), 'utf8')
    const favicon = fs.readFileSync(path.join(publicFolder, 'favicon.svg'), 'utf8')
    const drawing = / d="([^"]+)"/.exec(favicon)?.[1]

    expect(drawing).toBeTruthy()
    expect(logo).toContain(`d="${drawing}"`)
    for (const badge of ['badge-fr.svg', 'badge-en.svg']) {
      expect(fs.readFileSync(path.join(publicFolder, badge), 'utf8')).toContain(`d="${drawing}"`)
    }
  })

  it('stays out of search engines unless the build allows it', async () => {
    expect((await loadMetadata()).robots).toEqual({ index: false, follow: false })
    expect((await loadMetadata('true')).robots).toEqual({ index: true, follow: true })
  })

  it('ships every image it announces, at its size and in a format that phones and social networks read', async () => {
    const metadata = await loadMetadata()

    expect(metadata.openGraph?.images).toEqual([expect.objectContaining({ url: '/og-image.png', width: 1200, height: 630 })])
    expect(metadata.twitter?.images).toEqual(['/og-image.png'])
    expect(pngSize('og-image.png')).toEqual([1200, 630])
    expect(metadata.icons).toEqual({ icon: [{ url: '/favicon.svg', type: 'image/svg+xml' }], apple: '/apple-touch-icon.png' })
    expect(fs.existsSync(path.join(publicFolder, 'favicon.svg'))).toBe(true)
    expect(pngSize('apple-touch-icon.png')).toEqual([180, 180])

    const { icons } = JSON.parse(fs.readFileSync(path.join(publicFolder, 'manifest.json'), 'utf8'))
    const pngs = icons.filter((icon: { type: string }) => icon.type === 'image/png')
    expect(pngs.map((icon: { sizes: string }) => icon.sizes)).toEqual(['192x192', '512x512'])
    for (const icon of pngs) expect(pngSize(icon.src).join('x')).toBe(icon.sizes)
  })
})
