import { useState } from 'react'
import userEvent from '@testing-library/user-event'
import { render, screen, waitFor } from '@/__tests__/utils/test-utils'
import { LeadSearch } from '@/components/leads/LeadSearch'
import { leadsApi } from '@/lib/api'

jest.mock('@/lib/api', () => ({ leadsApi: { getSearchSuggestions: jest.fn() } }))

const suggest = jest.mocked(leadsApi.getSearchSuggestions)

function Search() {
  const [value, setValue] = useState('')
  return (
    <>
      <LeadSearch value={value} onChange={setValue} />
      <button onClick={() => setValue('ana')}>Saved filter</button>
    </>
  )
}

const box = () => screen.getByRole('combobox', { name: 'Rechercher des leads' })
const options = async () => (await screen.findAllByRole('option')).map((option) => option.textContent)

beforeEach(() => {
  suggest.mockReset()
  suggest.mockResolvedValue([
    { text: 'Analytical Engines', type: 'company', count: 2 },
    { text: 'Ada Lovelace', type: 'name', count: 1 },
  ])
})

describe('LeadSearch', () => {
  it('asks once the typing pauses, and searches the chosen suggestion', async () => {
    const user = userEvent.setup()
    render(<Search />)

    await user.type(box(), 'a')
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(suggest).not.toHaveBeenCalled()
    await user.type(box(), 'na')

    expect(await options()).toEqual(['Analytical EnginesEntreprise · 2 leads', 'Ada LovelaceNom'])
    expect(suggest.mock.calls).toEqual([['ana', 8]])
    await user.click(screen.getByRole('option', { name: /Ada Lovelace/ }))
    expect(box()).toHaveValue('Ada Lovelace')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('works with the keyboard', async () => {
    const user = userEvent.setup()
    render(<Search />)
    await user.type(box(), 'ana')
    await options()

    await user.keyboard('{ArrowUp}')
    expect(box()).toHaveAttribute('aria-activedescendant', screen.getByRole('option', { name: /Ada Lovelace/ }).id)
    await user.keyboard('{ArrowDown}{Enter}')
    expect(box()).toHaveValue('Analytical Engines')

    await user.type(box(), '{Backspace}')
    await options()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(box()).toHaveValue('Analytical Engine')
  })

  it('closes on Enter with nothing chosen, and when the box is left', async () => {
    const user = userEvent.setup()
    render(<Search />)
    await user.type(box(), 'ana')
    await options()
    await user.keyboard('{Enter}')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(box()).toHaveValue('ana')

    await user.type(box(), 'l')
    await options()
    await user.tab()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('stays closed when a saved filter fills the box after it was cleared', async () => {
    const user = userEvent.setup()
    render(<Search />)
    await user.type(box(), 'zz')
    await user.click(screen.getByRole('button', { name: 'Effacer la recherche' }))
    suggest.mockClear()

    await user.click(screen.getByRole('button', { name: 'Saved filter' }))
    await new Promise((resolve) => setTimeout(resolve, 350))

    expect(box()).toHaveValue('ana')
    expect(suggest).not.toHaveBeenCalled()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('keeps the search usable when suggestions fail', async () => {
    const user = userEvent.setup()
    suggest.mockRejectedValue(new Error('offline'))
    render(<Search />)
    await user.type(box(), 'ana')
    await waitFor(() => expect(suggest).toHaveBeenCalled())
    expect(box()).toHaveValue('ana')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })
})
