import type { ComponentProps } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { CancelTransferDialog } from './CancelTransferDialog.js'

const baseCounts = { currentList: 2, currentConnection: 3, all: 5 }

function clickRadio(index: number): void {
  const radio = screen.getAllByRole('radio')[index]
  if (!radio) throw new Error(`missing radio ${index}`)
  fireEvent.click(radio)
}

function renderDialog(overrides: Partial<ComponentProps<typeof CancelTransferDialog>> = {}) {
  const onClose = vi.fn()
  const onConfirm = vi.fn()
  render(
    <CancelTransferDialog
      currentListHint="transfer.queue.scopeCurrent · transfer.upload"
      counts={baseCounts}
      onClose={onClose}
      onConfirm={onConfirm}
      {...overrides}
    />,
  )
  return { onClose, onConfirm }
}

describe('CancelTransferDialog', () => {
  it('renders title, subtitle, scope options and actions', () => {
    renderDialog()

    expect(screen.getByText('transfer.cancelDialog.title')).not.toBeNull()
    expect(screen.getByText('transfer.cancelDialog.subtitle')).not.toBeNull()
    expect(screen.getByText('transfer.cancelDialog.currentList')).not.toBeNull()
    expect(screen.getByText('transfer.queue.scopeCurrent · transfer.upload')).not.toBeNull()
    expect(screen.getByText('transfer.cancelDialog.currentConnection')).not.toBeNull()
    expect(screen.getByText('transfer.cancelDialog.currentConnectionHint')).not.toBeNull()
    expect(screen.getByText('transfer.cancelDialog.all')).not.toBeNull()
    expect(screen.getByText('transfer.cancelDialog.allHint')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'common.action.close' })).not.toBeNull()
    expect(screen.getByRole('button', { name: 'transfer.cancelDialog.confirm' })).not.toBeNull()
  })

  it('defaults to the current list when it has tasks', () => {
    const { onConfirm } = renderDialog()

    fireEvent.click(screen.getByRole('button', { name: 'transfer.cancelDialog.confirm' }))

    expect(onConfirm).toHaveBeenCalledWith('currentList')
  })

  it('falls back to the current connection when the list is empty', () => {
    const { onConfirm } = renderDialog({
      counts: { currentList: 0, currentConnection: 2, all: 4 },
    })

    fireEvent.click(screen.getByRole('button', { name: 'transfer.cancelDialog.confirm' }))

    expect(onConfirm).toHaveBeenCalledWith('currentConnection')
  })

  it('falls back to all tasks when the list and connection are empty', () => {
    const { onConfirm } = renderDialog({
      counts: { currentList: 0, currentConnection: 0, all: 4 },
    })

    fireEvent.click(screen.getByRole('button', { name: 'transfer.cancelDialog.confirm' }))

    expect(onConfirm).toHaveBeenCalledWith('all')
  })

  it('confirms with the scope selected by the user', () => {
    const { onConfirm } = renderDialog()

    clickRadio(2)
    fireEvent.click(screen.getByRole('button', { name: 'transfer.cancelDialog.confirm' }))

    expect(onConfirm).toHaveBeenCalledWith('all')
  })

  it('disables confirm and shows a hint when the selected scope has no tasks', () => {
    const { onConfirm } = renderDialog({
      counts: { currentList: 2, currentConnection: 0, all: 5 },
    })

    clickRadio(1)

    expect(screen.getByText('transfer.cancelDialog.empty')).not.toBeNull()
    const confirm = screen.getByRole('button', { name: 'transfer.cancelDialog.confirm' })
    expect(confirm.hasAttribute('disabled')).toBe(true)

    fireEvent.click(confirm)
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('closes without confirming through the secondary button', () => {
    const { onClose, onConfirm } = renderDialog()

    fireEvent.click(screen.getByRole('button', { name: 'common.action.close' }))

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onConfirm).not.toHaveBeenCalled()
  })
})
