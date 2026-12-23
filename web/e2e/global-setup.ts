import { testUsers } from './fixtures/test-data'

const API_URL = process.env.NEXT_PUBLIC_API_URL || process.env.E2E_API_URL || 'http://localhost:5000'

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
  await ensureRegistered(testUsers.admin)
  await ensureRegistered(testUsers.user)
}
