import { create } from 'zustand'
import type { ConflictItem, ConflictResolution } from '@shared/types/transfer.js'

interface PendingConflictDialog {
  conflicts: ConflictItem[]
  resolve: (resolutions: ConflictResolution[] | null) => void
}

interface TransferConflictState {
  conflicts: ConflictItem[]
  dialogOpen: boolean
  dialogKey: number
  _resolveRef: ((resolutions: ConflictResolution[] | null) => void) | null
  _queue: PendingConflictDialog[]
}

interface TransferConflictActions {
  openDialog: (
    conflicts: ConflictItem[],
    resolve: (resolutions: ConflictResolution[] | null) => void,
  ) => void
  confirm: (resolutions: ConflictResolution[]) => void
  cancel: () => void
}

export const useTransferConflictStore = create<TransferConflictState & TransferConflictActions>()((
  set,
  get,
) => {
  const finish = (resolutions: ConflictResolution[] | null): void => {
    const state = get()
    const resolver = state._resolveRef
    const [next, ...rest] = state._queue
    if (next) {
      set({
        conflicts: next.conflicts,
        dialogOpen: true,
        dialogKey: state.dialogKey + 1,
        _resolveRef: next.resolve,
        _queue: rest,
      })
    } else {
      set({
        conflicts: [],
        dialogOpen: false,
        dialogKey: state.dialogKey + 1,
        _resolveRef: null,
        _queue: [],
      })
    }
    resolver?.(resolutions)
  }

  return {
    conflicts: [],
    dialogOpen: false,
    dialogKey: 0,
    _resolveRef: null,
    _queue: [],

    openDialog: (conflicts, resolve) => {
      const state = get()
      if (state.dialogOpen) {
        set({ _queue: [...state._queue, { conflicts, resolve }] })
        return
      }
      set({
        conflicts,
        dialogOpen: true,
        dialogKey: state.dialogKey + 1,
        _resolveRef: resolve,
      })
    },

    confirm: (resolutions) => {
      finish(resolutions)
    },

    cancel: () => {
      finish(null)
    },
  }
})
