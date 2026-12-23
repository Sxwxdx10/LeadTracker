import apiClient from '@/lib/api'
import { organizationApi } from '@/lib/organization-api'
import type { Organization, UpdateOrganizationDto } from '@/types/organization'

jest.mock('@/lib/api', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    delete: jest.fn(),
  },
}))

const mockedApi = {
  get: apiClient.get as jest.Mock,
  post: apiClient.post as jest.Mock,
  put: apiClient.put as jest.Mock,
  delete: apiClient.delete as jest.Mock,
}

const organization: Organization = {
  id: 'org-1',
  name: 'Acme',
  domain: 'acme',
  isActive: true,
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-02T00:00:00Z',
  logoUrl: 'https://cdn.example/logo.png',
  address: { street: '1 King', city: 'Toronto' },
}

describe('organizationApi', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    jest.spyOn(console, 'error').mockImplementation()
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('maps nested organization address and logo on get', async () => {
    mockedApi.get.mockResolvedValue({ data: organization })

    const result = await organizationApi.getOrganization()

    expect(mockedApi.get).toHaveBeenCalledWith('/api/organization')
    expect(result.address).toEqual({ street: '1 King', city: 'Toronto' })
    expect(result.logoUrl).toBe('https://cdn.example/logo.png')
  })

  it('maps flat backend address fields and logo fallback', async () => {
    mockedApi.get.mockResolvedValue({
      data: {
        id: 'org-2',
        name: 'Northwind',
        domain: 'northwind',
        isActive: true,
        createdAt: '2024-01-01T00:00:00Z',
        updatedAt: '2024-01-02T00:00:00Z',
        addressStreet: '99 Queen',
        addressCity: 'Montreal',
        addressState: 'QC',
        addressPostalCode: 'H2X 1Y4',
        addressCountry: 'Canada',
        logo: 'https://cdn.example/fallback.png',
      },
    })

    const result = await organizationApi.getOrganization()

    expect(result.address).toEqual({
      street: '99 Queen',
      city: 'Montreal',
      state: 'QC',
      postalCode: 'H2X 1Y4',
      country: 'Canada',
    })
    expect(result.logoUrl).toBe('https://cdn.example/fallback.png')
  })

  it('omits address when no nested or flat fields are present', async () => {
    mockedApi.get.mockResolvedValue({
      data: {
        id: 'org-3',
        name: 'Empty Address',
        domain: 'empty',
        isActive: true,
        createdAt: '2024-01-01T00:00:00Z',
        updatedAt: '2024-01-02T00:00:00Z',
      },
    })

    const result = await organizationApi.getOrganization()

    expect(result.address).toBeUndefined()
  })

  it('sends only populated trimmed fields when updating', async () => {
    mockedApi.put.mockResolvedValue({
      data: {
        ...organization,
        name: 'Acme Updated',
        addressStreet: '10 Main',
        addressCity: 'Ottawa',
        address: undefined,
      },
    })

    const dto: UpdateOrganizationDto = {
      name: '  Acme Updated  ',
      description: '  ',
      contactEmail: 'not-an-email',
      contactPhone: '  5145551212  ',
      website: ' https://acme.test ',
      timeZone: ' America/Toronto ',
      currency: ' CAD ',
      primaryColor: ' #111111 ',
      secondaryColor: '',
      address: {
        street: ' 10 Main ',
        city: ' Ottawa ',
        state: '  ',
        postalCode: ' K1A 0B1 ',
        country: ' Canada ',
      },
    }

    const result = await organizationApi.updateOrganization(dto)

    expect(mockedApi.put).toHaveBeenCalledWith('/api/organization', {
      name: 'Acme Updated',
      contactPhone: '5145551212',
      website: 'https://acme.test',
      timeZone: 'America/Toronto',
      currency: 'CAD',
      primaryColor: '#111111',
      addressStreet: '10 Main',
      addressCity: 'Ottawa',
      addressPostalCode: 'K1A 0B1',
      addressCountry: 'Canada',
    })
    expect(result.name).toBe('Acme Updated')
    expect(result.address).toEqual({ street: '10 Main', city: 'Ottawa' })
  })

  it('includes a valid contact email and description on update', async () => {
    mockedApi.put.mockResolvedValue({ data: organization })

    await organizationApi.updateOrganization({
      description: '  Sales org  ',
      contactEmail: '  billing@acme.test  ',
    })

    expect(mockedApi.put).toHaveBeenCalledWith('/api/organization', {
      description: 'Sales org',
      contactEmail: 'billing@acme.test',
    })
  })

  it('throws a French error when update fails', async () => {
    mockedApi.put.mockRejectedValue(new Error('500'))

    await expect(organizationApi.updateOrganization({ name: 'Acme' })).rejects.toThrow(
      "Erreur lors de la mise à jour de l'organisation"
    )
  })

  it('uploads a logo as multipart form data', async () => {
    const file = new File(['logo'], 'logo.png', { type: 'image/png' })
    mockedApi.post.mockResolvedValue({ data: { logoUrl: 'https://cdn.example/new.png' } })

    const result = await organizationApi.uploadLogo(file)

    expect(result).toEqual({ logoUrl: 'https://cdn.example/new.png' })
    expect(mockedApi.post).toHaveBeenCalledWith(
      '/api/organization/logo',
      expect.any(FormData),
      { headers: { 'Content-Type': 'multipart/form-data' } }
    )
    const formData = mockedApi.post.mock.calls[0]?.[1] as FormData
    expect(formData.get('logo')).toBe(file)
  })

  it('throws a French error when logo upload fails', async () => {
    mockedApi.post.mockRejectedValue(new Error('upload failed'))

    await expect(
      organizationApi.uploadLogo(new File(['x'], 'x.png', { type: 'image/png' }))
    ).rejects.toThrow('Erreur lors du téléchargement du logo')
  })

  it('returns domain settings from the API', async () => {
    const settings = { subdomain: 'acme', sslEnabled: false }
    mockedApi.get.mockResolvedValue({ data: settings })

    await expect(organizationApi.getDomainSettings()).resolves.toEqual(settings)
    expect(mockedApi.get).toHaveBeenCalledWith('/api/organization/domain')
  })

  it('falls back to demo domain settings when the request fails', async () => {
    mockedApi.get.mockRejectedValue(new Error('offline'))

    const result = await organizationApi.getDomainSettings()

    expect(result.subdomain).toBe('mon-org')
    expect(result.sslEnabled).toBe(true)
    expect(result.dnsSettings?.[0]?.recordType).toBe('CNAME')
  })

  it('updates domain settings', async () => {
    mockedApi.put.mockResolvedValue({ data: { subdomain: 'acme', sslEnabled: true } })

    await expect(organizationApi.updateDomainSettings({ sslEnabled: true })).resolves.toEqual({
      subdomain: 'acme',
      sslEnabled: true,
    })
    expect(mockedApi.put).toHaveBeenCalledWith('/api/organization/domain', { sslEnabled: true })
  })

  it('throws when domain update fails', async () => {
    mockedApi.put.mockRejectedValue(new Error('fail'))

    await expect(organizationApi.updateDomainSettings({ sslEnabled: false })).rejects.toThrow(
      'Erreur lors de la mise à jour des paramètres de domaine'
    )
  })

  it('verifies a domain', async () => {
    mockedApi.post.mockResolvedValue({ data: { verified: true } })

    await expect(organizationApi.verifyDomain('acme.test')).resolves.toEqual({ verified: true })
    expect(mockedApi.post).toHaveBeenCalledWith('/api/organization/domain/verify', { domain: 'acme.test' })
  })

  it('throws when domain verification fails', async () => {
    mockedApi.post.mockRejectedValue(new Error('fail'))

    await expect(organizationApi.verifyDomain('bad.test')).rejects.toThrow(
      'Erreur lors de la vérification du domaine'
    )
  })

  it('returns billing settings and invoices from the API', async () => {
    mockedApi.get
      .mockResolvedValueOnce({ data: { plan: { name: 'Starter' }, invoices: [] } })
      .mockResolvedValueOnce({ data: [{ id: 'inv-9', number: 'INV-9' }] })

    await expect(organizationApi.getBillingSettings()).resolves.toEqual({
      plan: { name: 'Starter' },
      invoices: [],
    })
    await expect(organizationApi.getInvoices()).resolves.toEqual([{ id: 'inv-9', number: 'INV-9' }])
  })

  it('falls back to demo billing settings and invoices', async () => {
    mockedApi.get.mockRejectedValue(new Error('offline'))

    const billing = await organizationApi.getBillingSettings()
    const invoices = await organizationApi.getInvoices()

    expect(billing.plan.name).toBe('Professional')
    expect(billing.paymentMethod?.lastFour).toBe('4242')
    expect(invoices).toHaveLength(2)
    expect(invoices[0]?.status).toBe('paid')
    expect(invoices[1]?.status).toBe('pending')
  })

  it('returns integrations from the API', async () => {
    mockedApi.get.mockResolvedValue({ data: [{ id: 'int-9', name: 'HubSpot' }] })

    await expect(organizationApi.getIntegrations()).resolves.toEqual([{ id: 'int-9', name: 'HubSpot' }])
  })

  it('returns an empty list when integrations endpoint is missing', async () => {
    mockedApi.get.mockRejectedValue({ response: { status: 404 } })

    await expect(organizationApi.getIntegrations()).resolves.toEqual([])
  })

  it('falls back to demo integrations for non-404 errors', async () => {
    mockedApi.get.mockRejectedValue({ response: { status: 500 } })

    const result = await organizationApi.getIntegrations()

    expect(result[0]?.provider).toBe('mailchimp')
  })

  it('returns available integrations and falls back on error', async () => {
    mockedApi.get.mockResolvedValueOnce({ data: [{ id: 'hubspot', name: 'HubSpot' }] })
    await expect(organizationApi.getAvailableIntegrations()).resolves.toEqual([
      { id: 'hubspot', name: 'HubSpot' },
    ])

    mockedApi.get.mockRejectedValueOnce(new Error('offline'))
    const fallback = await organizationApi.getAvailableIntegrations()
    expect(fallback.map((item) => item.id)).toEqual(['mailchimp', 'slack'])
  })

  it('connects and disconnects an integration', async () => {
    mockedApi.post.mockResolvedValue({ data: { id: 'mailchimp', status: 'active' } })
    mockedApi.delete.mockResolvedValue({})

    await expect(
      organizationApi.connectIntegration('mailchimp', { apiKey: 'abc' })
    ).resolves.toEqual({ id: 'mailchimp', status: 'active' })
    expect(mockedApi.post).toHaveBeenCalledWith('/api/organization/integrations/mailchimp', {
      apiKey: 'abc',
    })

    await organizationApi.disconnectIntegration('mailchimp')
    expect(mockedApi.delete).toHaveBeenCalledWith('/api/organization/integrations/mailchimp')
  })

  it('throws when connecting or disconnecting an integration fails', async () => {
    mockedApi.post.mockRejectedValue(new Error('fail'))
    mockedApi.delete.mockRejectedValue(new Error('fail'))

    await expect(organizationApi.connectIntegration('slack', {})).rejects.toThrow(
      "Erreur lors de la connexion de l'intégration"
    )
    await expect(organizationApi.disconnectIntegration('slack')).rejects.toThrow(
      "Erreur lors de la déconnexion de l'intégration"
    )
  })

  it('lists, creates, and deletes webhooks', async () => {
    mockedApi.get.mockResolvedValue({ data: [{ id: 'wh-9', name: 'CRM' }] })
    mockedApi.post.mockResolvedValue({ data: { id: 'wh-10', name: 'Billing' } })
    mockedApi.delete.mockResolvedValue({})

    await expect(organizationApi.getWebhooks()).resolves.toEqual([{ id: 'wh-9', name: 'CRM' }])
    await expect(
      organizationApi.createWebhook({
        name: 'Billing',
        url: 'https://hooks.example/billing',
        events: ['invoice.paid'],
      })
    ).resolves.toEqual({ id: 'wh-10', name: 'Billing' })
    await organizationApi.deleteWebhook('wh-10')

    expect(mockedApi.post).toHaveBeenCalledWith('/api/organization/webhooks', {
      name: 'Billing',
      url: 'https://hooks.example/billing',
      events: ['invoice.paid'],
    })
    expect(mockedApi.delete).toHaveBeenCalledWith('/api/organization/webhooks/wh-10')
  })

  it('falls back to a demo webhook and throws on webhook mutations', async () => {
    mockedApi.get.mockRejectedValue(new Error('offline'))
    const fallback = await organizationApi.getWebhooks()
    expect(fallback[0]?.id).toBe('wh-1')

    mockedApi.post.mockRejectedValue(new Error('fail'))
    mockedApi.delete.mockRejectedValue(new Error('fail'))
    await expect(
      organizationApi.createWebhook({ name: 'x', url: 'https://x.test', events: [] })
    ).rejects.toThrow('Erreur lors de la création du webhook')
    await expect(organizationApi.deleteWebhook('wh-1')).rejects.toThrow(
      'Erreur lors de la suppression du webhook'
    )
  })
})
