import userEvent from '@testing-library/user-event'
import { render, screen } from '@testing-library/react'
import { Menu } from '@/components/ui/menu'

const open = async () => {
  const user = userEvent.setup()
  const onSelect = jest.fn()
  render(<><Menu label="Affichage" items={[{ label: 'Chiffres', onSelect, checked: true }, { label: 'Couloirs', onSelect: jest.fn() }]} /><p>Ailleurs</p></>)
  await user.click(screen.getByRole('button', { name: 'Affichage' }))
  return { user, onSelect }
}

it('says what is on, runs what is chosen and closes', async () => {
  const { user, onSelect } = await open()
  const numbers = screen.getByRole('menuitemcheckbox', { name: 'Chiffres' })
  expect(numbers).toBeChecked()
  await user.click(numbers)
  expect(onSelect).toHaveBeenCalledTimes(1)
  expect(screen.queryByRole('menu')).not.toBeInTheDocument()
})

it('works with the keyboard', async () => {
  const { user } = await open()
  expect(screen.getByRole('menuitemcheckbox')).toHaveFocus()
  await user.keyboard('{ArrowDown}')
  expect(screen.getByRole('menuitem', { name: 'Couloirs' })).toHaveFocus()
  await user.keyboard('{ArrowDown}')
  expect(screen.getByRole('menuitemcheckbox')).toHaveFocus()
  await user.keyboard('{ArrowUp}{Escape}')
  expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Affichage' })).toHaveFocus()
})

it('closes on a click elsewhere', async () => {
  const { user } = await open()
  await user.click(screen.getByText('Ailleurs'))
  expect(screen.queryByRole('menu')).not.toBeInTheDocument()
})
