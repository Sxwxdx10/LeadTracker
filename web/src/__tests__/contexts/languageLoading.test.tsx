import { act, render, screen } from '@testing-library/react'
import { LanguageProvider } from '@/contexts/LanguageContext'
import { loadLanguage } from '@/lib/i18n'

jest.mock('@/lib/i18n', () => ({ ...jest.requireActual('@/lib/i18n'), loadLanguage: jest.fn() }))

async function openInEnglish(answer: (arrive: () => void, fail: (error: Error) => void) => void) {
  localStorage.setItem('leadtracker-language', 'en')
  let settle = () => {}
  jest.mocked(loadLanguage).mockReturnValue(new Promise((resolve, reject) => { settle = () => answer(resolve, reject) }))
  render(<LanguageProvider><input aria-label="email" /></LanguageProvider>)
  expect(screen.getByLabelText('email').closest('[inert]')).not.toBeNull()
  await act(async () => settle())
  expect(screen.getByLabelText('email').closest('[inert]')).toBeNull()
}

it('lets nothing be typed while the English texts load, because they replace the page', async () => {
  await openInEnglish((arrive) => arrive())
  expect(document.documentElement.lang).toBe('en')
})

it('stays usable in French when the English texts cannot be loaded', async () => {
  document.documentElement.lang = 'fr'
  jest.spyOn(console, 'error').mockImplementation(() => undefined)
  await openInEnglish((_, fail) => fail(new Error('offline')))
  expect(document.documentElement.lang).toBe('fr')
})
