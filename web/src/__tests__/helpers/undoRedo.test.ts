import { UndoRedoManager } from '@/utils/undoRedo'

describe('UndoRedoManager', () => {
  it('records, undoes, and redoes actions', async () => {
    const manager = new UndoRedoManager()
    const undo = jest.fn().mockResolvedValue(undefined)
    const redo = jest.fn().mockResolvedValue(undefined)

    manager.addAction({
      type: 'move',
      description: 'Move card',
      timestamp: Date.now(),
      data: { id: '1' },
      undo,
      redo,
    })

    expect(manager.canUndo()).toBe(true)
    expect(manager.getUndoDescription()).toBe('Annuler: Move card')
    expect(await manager.undo()).toBe(true)
    expect(undo).toHaveBeenCalled()
    expect(manager.canRedo()).toBe(true)
    expect(manager.getRedoDescription()).toBe('Refaire: Move card')
    expect(await manager.redo()).toBe(true)
    expect(redo).toHaveBeenCalled()
  })

  it('returns false when there is nothing to undo or redo', async () => {
    const manager = new UndoRedoManager()
    expect(await manager.undo()).toBe(false)
    expect(await manager.redo()).toBe(false)
    expect(manager.getCurrentAction()).toBeNull()
    manager.clear()
    expect(manager.canUndo()).toBe(false)
  })
})
