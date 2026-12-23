import { testUsers } from './fixtures/test-data'

const API_URL = process.env.NEXT_PUBLIC_API_URL || process.env.E2E_API_URL || 'http://localhost:5000'
const WEB_URL = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000'

async function waitForOk(url: string, label: string, attempts = 30) {
  let lastError = 'not attempted'
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(5000) })
      if (response.ok) {
        return
      }
      lastError = `${response.status} ${response.statusText}`
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error)
    }
    await new Promise((resolve) => setTimeout(resolve, 2000))
  }
  throw new Error(`${label} did not become ready at ${url}: ${lastError}`)
}

async function ensureRegistered(user: {
  email: string
  password: string
  firstName: string
  lastName: string
  organizationName: string
  organizationDomain: string
}) {
  const response = await fetch(`${API_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      password: user.password,
      confirmPassword: user.password,
      organizationName: user.organizationName,
      organizationDomain: user.organizationDomain,
    }),
    signal: AbortSignal.timeout(15000),
  })

  if (response.ok) {
    return
  }

  const body = await response.text()
  const alreadyExists = response.status === 400 || response.status === 409 || /existe déjà|already/i.test(body)
  if (!alreadyExists) {
    throw new Error(`Failed to seed e2e user ${user.email}: ${response.status} ${body}`)
  }
}

export default async function globalSetup() {
  await waitForOk(`${API_URL}/health/ready`, 'API')
  await waitForOk(`${WEB_URL}/login`, 'Web')
  await ensureRegistered(testUsers.admin)
  await ensureRegistered(testUsers.user)
}
