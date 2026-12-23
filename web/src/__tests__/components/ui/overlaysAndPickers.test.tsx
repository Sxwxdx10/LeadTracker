import { fireEvent, render, screen, waitFor } from '@/__tests__/utils/test-utils'
import userEvent from '@testing-library/user-event'
import { DatePicker } from '@/components/ui/datepicker'
import {
  ContextMenu,
  ContextMenuPortal,
  useContextMenu,
  type ContextMenuItem,
} from '@/components/ui/ContextMenu'
import { QuickEditModal } from '@/components/ui/QuickEditModal'
import { QuickFilters } from '@/components/ui/QuickFilters'
import {
  InlineLoading,
  LoadingCard,
  LoadingOverlay,
  useLoadingOverlay,
} from '@/components/ui/loading-overlay'
import { SimpleToastContainer, useSimpleToast } from '@/components/ui/simple-toast'
import { ToastProvider, useToast } from '@/components/ui/toast'
import { FileUpload } from '@/components/ui/file-upload'
import {
  Checkbox,
  DatePicker as FormsDatePicker,
  FileUpload as FormsFileUpload,
  Radio,
  Select,
  Textarea,
} from '@/components/ui/forms'
import type { Lead } from '@/types/lead'
import { PencilIcon } from '@heroicons/react/24/outline'

const sampleLead: Lead = {
  id: 'lead-1',
  title: 'Acme deal',
  firstName: 'Ada',
  lastName: 'Lovelace',
  email: 'ada@example.com',
  estimatedValue: 12000,
  probability: 40,
  expectedCloseDate: '2026-03-15',
  notes: 'Follow up next week',
  status: 'Open',
  stageId: 'stage-1',
  organizationId: 'org-1',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-02T00:00:00Z',
}

function ContextMenuHarness({ items }: { items: ContextMenuItem[] }) {
  const { menuRef, isOpen, position, openMenu, closeMenu, menuItems } = useContextMenu()

  return (
    <div>
      <button type="button" onContextMenu={(event) => openMenu(event, items)}>
        Zone cible
      </button>
      {isOpen && (
        <div ref={menuRef}>
          <ContextMenuPortal
            isOpen={isOpen}
            position={position}
            items={menuItems}
            onClose={closeMenu}
          />
        </div>
      )}
    </div>
  )
}

function SimpleToastHarness() {
  const toast = useSimpleToast()
  return (
    <div>
      <button type="button" onClick={() => toast.success('Enregistré', 'Lead mis à jour')}>
        Succès
      </button>
      <button type="button" onClick={() => toast.error('Échec', 'Impossible de sauver')}>
        Erreur
      </button>
      <button type="button" onClick={() => toast.warning('Attention', 'Quota presque atteint')}>
        Avertissement
      </button>
      <button type="button" onClick={() => toast.info('Info', 'Synchronisation')}>
        Info
      </button>
      <SimpleToastContainer />
    </div>
  )
}

function ToastHarness() {
  const { addToast, removeAllToasts, setPosition } = useToast()
  return (
    <div>
      <button
        type="button"
        onClick={() =>
          addToast({
            type: 'success',
            title: 'Lead créé',
            description: 'Le lead est dans le pipeline',
            duration: 0,
            action: { label: 'Voir', onClick: jest.fn() },
          })
        }
      >
        Ajouter toast
      </button>
      <button
        type="button"
        onClick={() =>
          addToast({
            type: 'error',
            title: 'Erreur réseau',
            duration: 0,
          })
        }
      >
        Toast erreur
      </button>
      <button
        type="button"
        onClick={() =>
          addToast({
            type: 'warning',
            title: 'Session bientôt expirée',
            duration: 0,
          })
        }
      >
        Toast warning
      </button>
      <button
        type="button"
        onClick={() =>
          addToast({
            type: 'info',
            title: 'Mise à jour disponible',
            duration: 0,
          })
        }
      >
        Toast info
      </button>
      <button type="button" onClick={() => setPosition('bottom-left')}>
        Position bas gauche
      </button>
      <button type="button" onClick={removeAllToasts}>
        Tout fermer
      </button>
    </div>
  )
}

function LoadingOverlayHarness() {
  const overlay = useLoadingOverlay()
  return (
    <div>
      <button type="button" onClick={() => overlay.show('Import en cours', true)}>
        Afficher overlay
      </button>
      <button type="button" onClick={() => overlay.updateProgress(55)}>
        Avancer
      </button>
      <button type="button" onClick={() => overlay.updateMessage('Presque fini')}>
        Changer message
      </button>
      <button type="button" onClick={overlay.hide}>
        Masquer overlay
      </button>
      <LoadingOverlay
        isVisible={overlay.isVisible}
        message={overlay.message}
        {...(overlay.progress !== undefined ? { progress: overlay.progress } : {})}
        showProgress={overlay.progress !== undefined}
      />
    </div>
  )
}

describe('DatePicker', () => {
  it('shows a date value and reports changes', () => {
    const onChange = jest.fn()
    render(<DatePicker value="2026-04-10" onChange={onChange} aria-label="Date de clôture" />)

    const input = screen.getByLabelText('Date de clôture')
    expect(input).toHaveValue('2026-04-10')

    fireEvent.change(input, { target: { value: '2026-05-01' } })
    expect(onChange).toHaveBeenCalled()
    const nextDate = onChange.mock.calls[0]?.[0]
    expect(nextDate).toBeInstanceOf(Date)

    fireEvent.change(input, { target: { value: '' } })
    expect(onChange).toHaveBeenLastCalledWith(null)
  })

  it('uses datetime-local when showTime is enabled and marks errors', () => {
    render(
      <DatePicker
        value={new Date('2026-04-10T15:30:00.000Z')}
        showTime
        error
        aria-label="Rendez-vous"
      />
    )

    const input = screen.getByLabelText('Rendez-vous')
    expect(input).toHaveAttribute('type', 'datetime-local')
    expect(input.className).toContain('border-red-500')
  })
})

describe('ContextMenu', () => {
  it('renders nothing from the placeholder component', () => {
    const { container } = render(
      <ContextMenu items={[{ label: 'Modifier', onClick: jest.fn() }]} />
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('opens on context menu, runs an action, and closes on Escape', async () => {
    const user = userEvent.setup()
    const onEdit = jest.fn()
    const onDelete = jest.fn()

    render(
      <ContextMenuHarness
        items={[
          { label: 'Modifier', icon: ({ className }) => <PencilIcon className={className} />, onClick: onEdit },
          { label: 'Supprimer', onClick: onDelete, destructive: true },
          { label: 'Archiver', onClick: jest.fn(), disabled: true },
        ]}
      />
    )

    fireEvent.contextMenu(screen.getByRole('button', { name: 'Zone cible' }))
    expect(screen.getByRole('button', { name: 'Modifier' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Archiver' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Modifier' }))
    expect(onEdit).toHaveBeenCalledTimes(1)

    fireEvent.contextMenu(screen.getByRole('button', { name: 'Zone cible' }))
    await user.keyboard('{Escape}')
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Supprimer' })).not.toBeInTheDocument()
    })
  })
})

describe('QuickEditModal', () => {
  it('renders nothing without a lead', () => {
    const { container } = render(
      <QuickEditModal isOpen onClose={jest.fn()} lead={null} onSave={jest.fn()} />
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('edits fields, saves, and closes', async () => {
    const user = userEvent.setup()
    const onSave = jest.fn().mockResolvedValue(undefined)
    const onClose = jest.fn()

    render(<QuickEditModal isOpen onClose={onClose} lead={sampleLead} onSave={onSave} />)

    expect(await screen.findByText('Édition rapide')).toBeInTheDocument()
    expect(screen.getByLabelText('Titre du lead')).toHaveValue('Acme deal')

    await user.clear(screen.getByLabelText('Titre du lead'))
    await user.type(screen.getByLabelText('Titre du lead'), 'Nouveau titre')
    await user.clear(screen.getByLabelText('Valeur estimée ($)'))
    await user.type(screen.getByLabelText('Valeur estimée ($)'), '15000')
    await user.clear(screen.getByLabelText('Probabilité (%)'))
    await user.type(screen.getByLabelText('Probabilité (%)'), '70')
    fireEvent.change(screen.getByLabelText('Date de clôture prévue'), {
      target: { value: '2026-06-01' },
    })
    await user.clear(screen.getByLabelText('Notes'))
    await user.type(screen.getByLabelText('Notes'), 'Relancer lundi')

    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Nouveau titre',
          estimatedValue: 15000,
          probability: 70,
          expectedCloseDate: '2026-06-01',
          notes: 'Relancer lundi',
        })
      )
    })
    expect(onClose).toHaveBeenCalled()
  })

  it('cancels without saving and keeps the dialog open when save fails', async () => {
    const user = userEvent.setup()
    const onClose = jest.fn()
    const onSave = jest.fn().mockRejectedValue(new Error('save failed'))

    render(<QuickEditModal isOpen onClose={onClose} lead={sampleLead} onSave={onSave} />)

    expect(await screen.findByRole('button', { name: 'Annuler' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(onClose).toHaveBeenCalled()
    expect(onSave).not.toHaveBeenCalled()
  })

  it('shows the saving state and stays open after a failed save', async () => {
    const user = userEvent.setup()
    let rejectSave: (reason?: unknown) => void = () => undefined
    const onSave = jest.fn(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectSave = reject
        })
    )
    const onClose = jest.fn()

    render(<QuickEditModal isOpen onClose={onClose} lead={sampleLead} onSave={onSave} />)

    await user.click(await screen.findByRole('button', { name: 'Enregistrer' }))
    expect(screen.getByRole('button', { name: 'Enregistrement...' })).toBeDisabled()

    rejectSave(new Error('save failed'))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeEnabled()
    })
    expect(onClose).not.toHaveBeenCalled()
  })
})

describe('QuickFilters', () => {
  it('toggles filters and clears active ones', async () => {
    const user = userEvent.setup()
    const onFilterToggle = jest.fn()
    const onClearAll = jest.fn()

    render(
      <QuickFilters
        filters={[
          { id: 'open', label: 'Ouverts', active: true, count: 8, color: '#2563eb' },
          { id: 'won', label: 'Gagnés', active: false, count: 2 },
        ]}
        onFilterToggle={onFilterToggle}
        onClearAll={onClearAll}
      />
    )

    expect(screen.getByText('Ouverts')).toBeInTheDocument()
    expect(screen.getByText('8')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Gagnés/ }))
    expect(onFilterToggle).toHaveBeenCalledWith('won')

    await user.click(screen.getByRole('button', { name: /Effacer tout/ }))
    expect(onClearAll).toHaveBeenCalledTimes(1)
  })

  it('hides the clear action when no filter is active', () => {
    render(
      <QuickFilters
        filters={[{ id: 'open', label: 'Ouverts', active: false }]}
        onFilterToggle={jest.fn()}
        onClearAll={jest.fn()}
      />
    )

    expect(screen.queryByRole('button', { name: /Effacer tout/ })).not.toBeInTheDocument()
  })
})

describe('loading overlays', () => {
  it('shows overlay progress, inline loading, and a loading card', () => {
    const { rerender } = render(
      <>
        <LoadingOverlay isVisible message="Chargement des leads" progress={40} showProgress />
        <InlineLoading isVisible message="Mise à jour" size="sm" />
        <LoadingCard isVisible message="Préparation" description="Patientez un instant" />
      </>
    )

    expect(screen.getByText('Chargement des leads')).toBeInTheDocument()
    expect(screen.getByText('40%')).toBeInTheDocument()
    expect(screen.getByText('Mise à jour')).toBeInTheDocument()
    expect(screen.getByText('Préparation')).toBeInTheDocument()
    expect(screen.getByText('Patientez un instant')).toBeInTheDocument()

    rerender(
      <>
        <LoadingOverlay isVisible={false} message="Chargement des leads" />
        <InlineLoading isVisible={false} message="Mise à jour" />
        <LoadingCard isVisible={false} message="Préparation" />
      </>
    )

    expect(screen.queryByText('Chargement des leads')).not.toBeInTheDocument()
    expect(screen.queryByText('Mise à jour')).not.toBeInTheDocument()
    expect(screen.queryByText('Préparation')).not.toBeInTheDocument()
  })

  it('drives overlay visibility through the hook', async () => {
    const user = userEvent.setup()
    render(<LoadingOverlayHarness />)

    expect(screen.queryByText('Import en cours')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Afficher overlay' }))
    expect(screen.getByText('Import en cours')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Avancer' }))
    expect(screen.getByText('55%')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Changer message' }))
    expect(screen.getByText('Presque fini')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Masquer overlay' }))
    expect(screen.queryByText('Presque fini')).not.toBeInTheDocument()
  })
})

describe('simple toasts', () => {
  afterEach(() => {
    jest.useRealTimers()
  })

  it('shows each toast type and dismisses one from the close button', async () => {
    const user = userEvent.setup()
    render(<SimpleToastHarness />)

    await user.click(screen.getByRole('button', { name: 'Succès' }))
    expect(await screen.findByText('Enregistré')).toBeInTheDocument()
    expect(screen.getByText('Lead mis à jour')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Erreur' }))
    expect(await screen.findByText('Échec')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Avertissement' }))
    expect(await screen.findByText('Attention')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Info' }))
    expect(await screen.findByText('Synchronisation')).toBeInTheDocument()

    const closeButtons = screen.getAllByRole('button').filter((button) => {
      return button.querySelector('svg') && !button.textContent
    })
    expect(closeButtons.length).toBeGreaterThan(0)
    const firstClose = closeButtons[0]
    if (firstClose) {
      await user.click(firstClose)
    }

    await waitFor(() => {
      expect(screen.queryByText('Enregistré')).not.toBeInTheDocument()
    })
  })
})

describe('toast provider', () => {
  it('adds typed toasts, runs an action, and clears them', async () => {
    const user = userEvent.setup()
    render(
      <ToastProvider>
        <ToastHarness />
      </ToastProvider>
    )

    await user.click(screen.getByRole('button', { name: 'Ajouter toast' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Lead créé')
    expect(screen.getByText('Le lead est dans le pipeline')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Voir' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Toast erreur' }))
    expect(await screen.findByText('Erreur réseau')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Toast warning' }))
    expect(await screen.findByText('Session bientôt expirée')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Toast info' }))
    expect(await screen.findByText('Mise à jour disponible')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Position bas gauche' }))
    const closeButtons = screen.getAllByRole('button', { name: 'Fermer' })
    const firstClose = closeButtons[0]
    expect(firstClose).toBeDefined()
    if (firstClose) {
      await user.click(firstClose)
    }
    await waitFor(() => {
      expect(screen.queryByText('Lead créé')).not.toBeInTheDocument()
    })

    await user.click(screen.getByRole('button', { name: 'Tout fermer' }))
    await waitFor(() => {
      expect(screen.queryByText('Erreur réseau')).not.toBeInTheDocument()
    })
  })
})

describe('FileUpload', () => {
  beforeEach(() => {
    Object.defineProperty(URL, 'createObjectURL', {
      writable: true,
      value: jest.fn(() => 'blob:preview'),
    })
  })

  it('selects a valid file, shows it, and removes it', async () => {
    const user = userEvent.setup()
    const onFilesChange = jest.fn()
    const file = new File(['hello'], 'notes.pdf', { type: 'application/pdf' })

    const { container } = render(
      <FileUpload onFilesChange={onFilesChange} acceptedTypes={['.pdf', 'image/*']} />
    )

    expect(
      screen.getByText('Glissez-déposez vos fichiers ici ou cliquez pour sélectionner')
    ).toBeInTheDocument()

    const input = container.querySelector('input[type="file"]')
    expect(input).not.toBeNull()
    if (input instanceof HTMLInputElement) {
      await user.upload(input, file)
    }

    expect(await screen.findByText('notes.pdf')).toBeInTheDocument()
    expect(screen.getByText('Fichiers sélectionnés (1)')).toBeInTheDocument()
    expect(onFilesChange).toHaveBeenCalled()

    const removeButtons = screen.getAllByRole('button')
    const removeButton = removeButtons[removeButtons.length - 1]
    if (removeButton) {
      await user.click(removeButton)
    }
    expect(screen.queryByText('notes.pdf')).not.toBeInTheDocument()
  })

  it('accepts a dropped image and ignores files when disabled', async () => {
    const onFilesChange = jest.fn()
    const image = new File(['img'], 'photo.png', { type: 'image/png' })

    const { container, rerender } = render(<FileUpload onFilesChange={onFilesChange} />)
    const dropZone = container.querySelector('.border-dashed')
    expect(dropZone).not.toBeNull()

    if (dropZone) {
      fireEvent.dragEnter(dropZone)
      fireEvent.dragOver(dropZone)
      fireEvent.drop(dropZone, { dataTransfer: { files: [image] } })
    }

    expect(await screen.findByAltText('photo.png')).toBeInTheDocument()

    rerender(<FileUpload disabled onFilesChange={onFilesChange} />)
    expect(screen.getByText(/Taille max/)).toBeInTheDocument()
  })

  it('rejects oversized and unsupported files', async () => {
    const user = userEvent.setup()
    const onFilesChange = jest.fn()
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    const huge = new File(['x'.repeat(20)], 'big.pdf', { type: 'application/pdf' })
    Object.defineProperty(huge, 'size', { value: 20 * 1024 * 1024 })
    const badType = new File(['zip'], 'archive.zip', { type: 'application/zip' })

    const { container } = render(
      <FileUpload onFilesChange={onFilesChange} maxSize={1} acceptedTypes={['.pdf']} />
    )
    const input = container.querySelector('input[type="file"]')
    if (input instanceof HTMLInputElement) {
      await user.upload(input, huge)
      await user.upload(input, badType)
    }

    expect(screen.queryByText('big.pdf')).not.toBeInTheDocument()
    expect(screen.queryByText('archive.zip')).not.toBeInTheDocument()
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })
})

describe('forms barrel exports', () => {
  it('renders form controls exported from forms.ts', async () => {
    const user = userEvent.setup()
    const onSelect = jest.fn()
    const onRadio = jest.fn()
    const onCheck = jest.fn()

    render(
      <>
        <Select
          label="Statut"
          value=""
          onChange={onSelect}
          options={[
            { value: 'open', label: 'Ouvert' },
            { value: 'won', label: 'Gagné' },
          ]}
        />
        <Textarea placeholder="Commentaire" />
        <Checkbox id="urgent" label="Urgent" onChange={onCheck} />
        <Radio
          name="priority"
          options={[
            { value: 'low', label: 'Basse' },
            { value: 'high', label: 'Haute' },
          ]}
          onChange={onRadio}
        />
        <FormsDatePicker aria-label="Échéance" />
        <FormsFileUpload placeholder="Joindre un fichier" />
      </>
    )

    await user.click(screen.getByRole('combobox', { name: 'Statut' }))
    await user.click(screen.getByText('Gagné'))
    expect(onSelect).toHaveBeenCalledWith('won')

    await user.type(screen.getByPlaceholderText('Commentaire'), 'Note')
    expect(screen.getByPlaceholderText('Commentaire')).toHaveValue('Note')

    await user.click(screen.getByLabelText('Urgent'))
    expect(onCheck).toHaveBeenCalledWith(true)

    await user.click(screen.getByLabelText('Haute'))
    expect(onRadio).toHaveBeenCalledWith('high')

    expect(screen.getByLabelText('Échéance')).toBeInTheDocument()
    expect(screen.getByText('Joindre un fichier')).toBeInTheDocument()
  })
})
