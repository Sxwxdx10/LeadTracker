import { createRequire } from 'module'
import { setImmediate as nodeSetImmediate } from 'timers'
import { TextDecoder, TextEncoder } from 'util'

const globalWithWebApis = globalThis as typeof globalThis & {
  TextDecoder?: typeof TextDecoder
  TextEncoder?: typeof TextEncoder
  setImmediate?: typeof setImmediate
  Headers?: typeof Headers
  Request?: typeof Request
  Response?: typeof Response
}

if (typeof globalWithWebApis.TextDecoder === 'undefined') {
  globalWithWebApis.TextDecoder = TextDecoder as typeof globalThis.TextDecoder
}
if (typeof globalWithWebApis.TextEncoder === 'undefined') {
  globalWithWebApis.TextEncoder = TextEncoder as typeof globalThis.TextEncoder
}
if (typeof globalWithWebApis.setImmediate === 'undefined') {
  globalWithWebApis.setImmediate = nodeSetImmediate as typeof setImmediate
}

const requireModule = createRequire(__filename)
const edgePrimitives = requireModule('next/dist/compiled/@edge-runtime/primitives') as {
  Headers: typeof Headers
  Request: typeof Request
  Response: typeof Response
}

if (typeof globalWithWebApis.Request === 'undefined') {
  globalWithWebApis.Headers = edgePrimitives.Headers
  globalWithWebApis.Request = edgePrimitives.Request
  globalWithWebApis.Response = edgePrimitives.Response
}

const { GET } = requireModule('../../app/api/health/route') as {
  GET: () => Promise<Response>
}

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
