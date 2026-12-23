import { render, screen } from '@/__tests__/utils/test-utils'
import userEvent from '@testing-library/user-event'
import { Avatar } from '@/components/ui/Avatar'
import { Breadcrumb } from '@/components/ui/breadcrumb'
import { FilterPill } from '@/components/ui/FilterPill'
import { Radio } from '@/components/ui/radio'
import { ScreenReaderOnly } from '@/components/ui/ScreenReaderOnly'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

describe('more UI primitives', () => {
  it('renders avatar initials and breadcrumb labels', () => {
    render(
      <>
        <Avatar name="Ada Lovelace" />
        <Breadcrumb items={[{ label: 'Leads', href: '/leads' }, { label: 'Ada' }]} />
      </>
    )
    expect(screen.getByText('AL')).toBeInTheDocument()
    expect(screen.getByText('Leads')).toBeInTheDocument()
    expect(screen.getByText('Ada')).toBeInTheDocument()
  })

  it('removes a filter pill and selects a radio option', async () => {
    const user = userEvent.setup()
    const onRemove = jest.fn()
    const onChange = jest.fn()
    render(
      <>
        <FilterPill label="Open" onRemove={onRemove} />
        <Radio
          name="status"
          options={[{ value: 'open', label: 'Open' }, { value: 'won', label: 'Won' }]}
          onChange={onChange}
        />
        <ScreenReaderOnly>Hidden help</ScreenReaderOnly>
      </>
    )
    await user.click(screen.getByRole('button', { name: /supprimer le filtre Open/i }))
    expect(onRemove).toHaveBeenCalled()
    await user.click(screen.getByLabelText('Won'))
    expect(onChange).toHaveBeenCalledWith('won')
    expect(screen.getByText('Hidden help')).toBeInTheDocument()
  })

  it('renders a table and switches tabs', async () => {
    const user = userEvent.setup()
    render(
      <>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell>Ada</TableCell>
            </TableRow>
          </TableBody>
        </Table>
        <Tabs defaultValue="one">
          <TabsList>
            <TabsTrigger value="one">One</TabsTrigger>
            <TabsTrigger value="two">Two</TabsTrigger>
          </TabsList>
          <TabsContent value="one">First panel</TabsContent>
          <TabsContent value="two">Second panel</TabsContent>
        </Tabs>
      </>
    )
    expect(screen.getByText('Ada')).toBeInTheDocument()
    expect(screen.getByText('First panel')).toBeInTheDocument()
    await user.click(screen.getByText('Two'))
    expect(screen.getByText('Second panel')).toBeInTheDocument()
  })
})
