/**
 * @jest-environment node
 */

import { GET } from '../../app/api/health/route'

describe('GET /api/health', () => {
  it('returns an ok payload with service name and ISO timestamp', async () => {
    const before = Date.now()
    const response = await GET()
    const after = Date.now()

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('application/json')

    const body = (await response.json()) as {
      status: string
      timestamp: string
      service: string
    }

    expect(body.status).toBe('ok')
    expect(body.service).toBe('leadtracker-web')
    const timestamp = Date.parse(body.timestamp)
    expect(Number.isNaN(timestamp)).toBe(false)
    expect(timestamp).toBeGreaterThanOrEqual(before)
    expect(timestamp).toBeLessThanOrEqual(after)
  })
})
