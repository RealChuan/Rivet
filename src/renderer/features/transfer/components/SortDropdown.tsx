import { ChevronDown, ListFilter } from 'lucide-react'
import { Popover as PopoverPrimitive } from 'radix-ui'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { SORT_ORDER, type SortOrderWithDirection } from '@shared/constants/sort.js'
import { type TransferSortField, TRANSFER_SORT_FIELD } from '@shared/constants/transfer.js'
import { cn } from '../../../utils/index.js'

const SORT_FIELDS: TransferSortField[] = [
  TRANSFER_SORT_FIELD.CREATED_AT,
  TRANSFER_SORT_FIELD.NAME,
  TRANSFER_SORT_FIELD.STATUS,
  TRANSFER_SORT_FIELD.REMAINING_TIME,
]

interface SortDropdownProps {
  sortBy: TransferSortField
  sortOrder: SortOrderWithDirection
  onSort: (field: TransferSortField, order: SortOrderWithDirection) => void
}

export const SortDropdown = ({ sortBy, sortOrder, onSort }: SortDropdownProps) => {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)

  const getFieldLabel = (field: TransferSortField) => {
    switch (field) {
      case TRANSFER_SORT_FIELD.CREATED_AT:
        return t(($) => $.transfer.sort.time)
      case TRANSFER_SORT_FIELD.NAME:
        return t(($) => $.transfer.sort.name)
      case TRANSFER_SORT_FIELD.STATUS:
        return t(($) => $.transfer.sort.status)
      case TRANSFER_SORT_FIELD.REMAINING_TIME:
        return t(($) => $.transfer.sort.remainingTime)
    }
  }

  const isActive = (field: TransferSortField, order: SortOrderWithDirection) =>
    sortBy === field && sortOrder === order

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Trigger asChild>
        <button
          type="button"
          className="flex items-center gap-1 px-2.5 py-1 rounded-md text-xs text-text-muted hover:text-text border border-border bg-surface hover:bg-hover transition-colors cursor-default"
          aria-label={t(($) => $.transfer.action.sort)}
        >
          <ListFilter className="w-3.5 h-3.5" />
          <ChevronDown className="w-2.5 h-2.5" />
        </button>
      </PopoverPrimitive.Trigger>

      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          sideOffset={4}
          align="end"
          className={cn(
            'z-50 min-w-50 p-3 rounded-lg border border-glass-border',
            'bg-glass-bg shadow-dropdown',
            'animate-menu-in',
          )}
        >
          {SORT_FIELDS.map((field) => (
            <div key={field} className="mb-3 last:mb-0">
              <div className="text-xs text-text-muted mb-1.5">{getFieldLabel(field)}</div>
              <div className="flex gap-2">
                <button
                  type="button"
                  className={cn(
                    'flex-1 px-3 py-1.5 rounded-md text-xs border cursor-default transition-colors',
                    isActive(field, SORT_ORDER.ASC)
                      ? 'border-accent text-accent bg-accent-light'
                      : 'border-border text-text bg-transparent hover:bg-hover',
                  )}
                  onClick={() => {
                    onSort(field, SORT_ORDER.ASC)
                    setOpen(false)
                  }}
                >
                  {t(($) => $.common.sort.asc)}
                </button>
                <button
                  type="button"
                  className={cn(
                    'flex-1 px-3 py-1.5 rounded-md text-xs border cursor-default transition-colors',
                    isActive(field, SORT_ORDER.DESC)
                      ? 'border-accent text-accent bg-accent-light'
                      : 'border-border text-text bg-transparent hover:bg-hover',
                  )}
                  onClick={() => {
                    onSort(field, SORT_ORDER.DESC)
                    setOpen(false)
                  }}
                >
                  {t(($) => $.common.sort.desc)}
                </button>
              </div>
            </div>
          ))}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  )
}
