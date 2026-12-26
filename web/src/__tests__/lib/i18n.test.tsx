import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LanguageSelector } from '@/components/LanguageSelector'
import { Providers } from '@/components/providers'
import { DeleteLeadDialog } from '@/components/leads/DeleteLeadDialog'
import { describeImport } from '@/components/leads/import/importResult'
import { CalendarView } from '@/components/views/CalendarView'
import { LanguageProvider } from '@/contexts/LanguageContext'
import { loadLanguage, setCurrentLanguage } from '@/lib/i18n'
import { plural, t } from '@/lib/i18nScreens'
import { formatAmount, formatDate } from '@/lib/utils'
import en from '@/locales/en.json'
import enScreens from '@/locales/en.screens.json'
import fr from '@/locales/fr.json'
import frScreens from '@/locales/fr.screens.json'
import { ROLE_DISPLAY_NAMES } from '@/types/user'
import { leadsToCsv } from '@/utils/csvExport'

jest.mock('@/lib/tasksApi', () => ({ tasksApi: { getTasksByLead: jest.fn().mockResolvedValue([]) } }))

const texts = (catalog: object, path = ''): [string, string][] =>
  Object.entries(catalog).flatMap(([key, value]) =>
    typeof value === 'string' ? [[path + key, value] as [string, string]] : texts(value, `${path}${key}.`))

const placeholders = (text: string) => [...text.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1])
const spaces = (text: string) => text.replace(/\s/g, ' ')

async function speakEnglish() {
  await loadLanguage('en')
  setCurrentLanguage('en')
}

beforeEach(() => {
  localStorage.clear()
  setCurrentLanguage('fr')
})
afterAll(() => setCurrentLanguage('fr'))

describe('the French and English files', () => {
  const french = new Map(texts({ ...fr, ...frScreens }))
  const english = new Map(texts({ ...en, ...enScreens }))

  it('hold the same texts', () => {
    expect([...english.keys()].sort()).toEqual([...french.keys()].sort())
    expect([...french, ...english].filter(([, text]) => !text.trim())).toEqual([])
  })

  it('show the same values', () => {
    // French marks the plural of adjectives and verbs too: "2 leads sélectionnés" is "2 leads selected".
    const onlyInFrench = ['s', 's2', 'verb']
    const different = [...french].filter(([key, text]) => {
      const values = placeholders(text)
      const translated = placeholders(english.get(key) ?? '')
      return translated.some((value) => !values.includes(value))
        || values.some((value) => !translated.includes(value) && !onlyInFrench.includes(value!))
    })
    expect(different).toEqual([])
  })

  it('leave no French in the English texts', () => {
    expect([...english].filter(([, text]) => /[àâçéèêëîïôùûœ«»]/i.test(text))).toEqual([])
  })
})

describe('the current language', () => {
  it('writes texts, plurals, amounts, dates and exports in French first', () => {
    expect(t('common.nombreLeads', { count: 0, s: plural(0) })).toBe('0 lead')
    expect(t('common.nombreLeads', { count: 2, s: plural(2) })).toBe('2 leads')
    expect(spaces(formatAmount(16300))).toBe('16 300,00 $')
    expect(formatDate('2026-12-26')).toBe('26 décembre 2026')
    expect(ROLE_DISPLAY_NAMES.viewer).toBe('Lecture seule')
    expect(leadsToCsv([])).toContain('Titre,Prénom,Nom,')
  })

  it('writes them in English once English is chosen', async () => {
    await speakEnglish()

    expect(t('common.nombreLeads', { count: 0, s: plural(0) })).toBe('0 leads')
    expect(t('common.nombreLeads', { count: 1, s: plural(1) })).toBe('1 lead')
    expect(formatAmount(16300)).toBe('$16,300.00')
    expect(formatDate('2026-12-26')).toBe('December 26, 2026')
    expect(ROLE_DISPLAY_NAMES.viewer).toBe('Read only')
    expect(leadsToCsv([])).toContain('Title,First name,Last name,')
    expect(describeImport({ successCount: 2, errorCount: 1, duplicateCount: 0, nextStepCount: 1, errors: [{ rowNumber: 4 }] } as never).description)
      .toBe('2 leads created, 1 next step created, row 4 has an error')
  })
})

describe('choosing a language', () => {
  const app = (
    <LanguageProvider>
      <LanguageSelector />
      <CalendarView leads={[]} />
    </LanguageProvider>
  )

  it('changes the texts on the screen and keeps the choice for the next visit', async () => {
    const user = userEvent.setup()
    const { unmount } = render(app)
    expect(screen.getByRole('button', { name: "Aujourd'hui" })).toBeInTheDocument()
    expect(screen.getByText('Lun')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Choisir la langue' }))
    await user.click(screen.getByRole('menuitem', { name: 'English' }))

    expect(await screen.findByRole('button', { name: 'Today' })).toBeInTheDocument()
    expect(screen.getByText('Mon')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: "Aujourd'hui" })).not.toBeInTheDocument()
    expect(document.documentElement.lang).toBe('en')

    unmount()
    setCurrentLanguage('fr')
    render(app)
    expect(await screen.findByRole('button', { name: 'Today' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Select language' }))
    await user.click(screen.getByRole('menuitem', { name: 'Français' }))
    expect(screen.getByRole('button', { name: "Aujourd'hui" })).toBeInTheDocument()
    expect(localStorage.getItem('leadtracker-language')).toBe('fr')
  })

  it('asks for a deletion in the chosen language', async () => {
    localStorage.setItem('leadtracker-language', 'en')
    render(
      <Providers>
        <LanguageProvider>
          <DeleteLeadDialog lead={{ id: 'lead-1', title: 'Site web' }} onClose={jest.fn()} />
        </LanguageProvider>
      </Providers>
    )

    expect(await screen.findByText('Are you sure you want to delete the lead "Site web"?')).toBeInTheDocument()
  })
})
