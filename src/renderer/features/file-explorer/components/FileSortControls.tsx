import type React from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import { Popover as PopoverPrimitive } from 'radix-ui'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import {
  FOLDER_ORDER,
  GROUP_BY,
  SORT_FIELD,
  SORT_ORDER,
  type FileExplorerSortField,
  type FileGroupBy,
  type FolderOrder,
  type SortOrderWithDirection,
} from '@shared/constants/index.js'
import { cn } from '../../../utils/index.js'
import {
  selectFileViewPreferences,
  useFileViewPreferencesStore,
} from '../stores/view-preferences.js'
import { resolveSortField } from '../utils/file-sort.js'

const ICON_CLASS = 'w-4 h-4 stroke-current stroke-2'
const SMALL_ICON_CLASS = 'size-3.5 stroke-current stroke-2'

const optionClass = (active: boolean): string =>
  cn(
    'flex items-center justify-center rounded-md px-2 py-1.5 text-xs transition-colors duration-150',
    'focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:outline-offset-2',
    active
      ? 'bg-surface text-accent font-medium shadow-sm ring-1 ring-glass-border'
      : 'text-text-muted hover:bg-hover hover:text-text',
  )

interface SortOptionButtonProps {
  active: boolean
  label: string
  onClick: () => void
  testId: string
}

const SortOptionButton = ({ active, label, onClick, testId }: SortOptionButtonProps) => (
  <button
    type="button"
    aria-pressed={active}
    data-testid={testId}
    onClick={onClick}
    className={cn(optionClass(active), 'flex-1')}
  >
    {label}
  </button>
)

interface DirectionButtonProps {
  active: boolean
  label: string
  onClick: () => void
  testId: string
  children: React.ReactNode
}

const DirectionButton = ({ active, label, onClick, testId, children }: DirectionButtonProps) => (
  <button
    type="button"
    aria-label={label}
    aria-pressed={active}
    title={label}
    data-testid={testId}
    onClick={onClick}
    className={cn(
      'flex items-center justify-center rounded-md size-6 transition-colors duration-150',
      'focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:outline-offset-2',
      active
        ? 'bg-surface text-accent shadow-sm ring-1 ring-glass-border'
        : 'text-text-muted hover:bg-hover hover:text-text',
    )}
  >
    {children}
  </button>
)

interface FileSortControlsProps {
  connectionId: string
  isSftp: boolean
}

export const FileSortControls = ({ connectionId, isSftp }: FileSortControlsProps) => {
  const { t } = useTranslation()
  const fieldLabelId = useId()
  const groupLabelId = useId()
  const foldersLabelId = useId()
  const preferences = useFileViewPreferencesStore((state) =>
    selectFileViewPreferences(state, connectionId),
  )
  const updatePreferences = useFileViewPreferencesStore((state) => state.update)
  const activeSortBy = resolveSortField(preferences.sortBy, isSftp)

  const fieldOptions: { value: FileExplorerSortField; label: string; testId: string }[] = [
    {
      value: SORT_FIELD.NAME,
      label: t(($) => $.fileExplorerList.name),
      testId: 'sort-field-name',
    },
    ...(isSftp
      ? [
          {
            value: SORT_FIELD.PERMISSIONS,
            label: t(($) => $.fileExplorerList.permissions),
            testId: 'sort-field-permissions',
          },
          {
            value: SORT_FIELD.OWNER,
            label: t(($) => $.fileExplorerList.owner),
            testId: 'sort-field-owner',
          },
        ]
      : []),
    {
      value: SORT_FIELD.KIND,
      label: t(($) => $.fileExplorerList.type),
      testId: 'sort-field-kind',
    },
    {
      value: SORT_FIELD.SIZE,
      label: t(($) => $.fileExplorerList.size),
      testId: 'sort-field-size',
    },
    {
      value: SORT_FIELD.MODIFY_TIME,
      label: t(($) => $.fileExplorerList.dateModified),
      testId: 'sort-field-modify-time',
    },
  ]

  const orderOptions: { value: SortOrderWithDirection; label: string; testId: string }[] = [
    {
      value: SORT_ORDER.ASC,
      label: t(($) => $.common.sort.asc),
      testId: 'sort-order-asc',
    },
    {
      value: SORT_ORDER.DESC,
      label: t(($) => $.common.sort.desc),
      testId: 'sort-order-desc',
    },
  ]

  const groupOptions: { value: FileGroupBy; label: string; testId: string }[] = [
    {
      value: GROUP_BY.NONE,
      label: t(($) => $.fileView.groupNone),
      testId: 'sort-group-none',
    },
    {
      value: GROUP_BY.SORT,
      label: t(($) => $.fileView.groupSameAsSort),
      testId: 'sort-group-sort',
    },
    {
      value: SORT_FIELD.NAME,
      label: t(($) => $.fileExplorerList.name),
      testId: 'sort-group-name',
    },
    {
      value: SORT_FIELD.KIND,
      label: t(($) => $.fileExplorerList.type),
      testId: 'sort-group-kind',
    },
    {
      value: SORT_FIELD.SIZE,
      label: t(($) => $.fileExplorerList.size),
      testId: 'sort-group-size',
    },
    {
      value: SORT_FIELD.MODIFY_TIME,
      label: t(($) => $.fileExplorerList.dateModified),
      testId: 'sort-group-modify-time',
    },
    ...(isSftp
      ? [
          {
            value: SORT_FIELD.PERMISSIONS,
            label: t(($) => $.fileExplorerList.permissions),
            testId: 'sort-group-permissions',
          },
          {
            value: SORT_FIELD.OWNER,
            label: t(($) => $.fileExplorerList.owner),
            testId: 'sort-group-owner',
          },
        ]
      : []),
  ]

  const folderOrderOptions: { value: FolderOrder; label: string; testId: string }[] = [
    {
      value: FOLDER_ORDER.FOLLOW,
      label: t(($) => $.fileView.foldersFollow),
      testId: 'sort-folders-follow',
    },
    {
      value: FOLDER_ORDER.ALWAYS_FIRST,
      label: t(($) => $.fileView.foldersAlwaysFirst),
      testId: 'sort-folders-first',
    },
    {
      value: FOLDER_ORDER.MIXED,
      label: t(($) => $.fileView.foldersMixed),
      testId: 'sort-folders-mixed',
    },
  ]

  return (
    <PopoverPrimitive.Root>
      <PopoverPrimitive.Trigger asChild>
        <button
          type="button"
          aria-label={t(($) => $.fileView.sort)}
          title={t(($) => $.fileView.sort)}
          data-testid="sort-options"
          className={cn(
            'flex items-center justify-center shrink-0 rounded-md border-none bg-transparent size-7',
            'text-text-muted hover:bg-hover hover:text-text transition-colors duration-150',
            'data-[state=open]:bg-hover data-[state=open]:text-text',
            'focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:outline-offset-2',
          )}
        >
          <ArrowUpDown className={ICON_CLASS} />
        </button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="end"
          sideOffset={6}
          data-testid="sort-options-panel"
          className="w-72 z-1000 flex flex-col gap-3.5 rounded-lg border border-glass-border bg-glass-bg p-3 shadow-dropdown outline-none animate-menu-in"
        >
          <section>
            <div className="flex items-center justify-between gap-2">
              <div id={fieldLabelId} className="text-xs font-medium text-text">
                {t(($) => $.fileView.sortBy)}
              </div>
              <div
                role="group"
                aria-label={t(($) => $.fileView.sortDirection)}
                className="flex items-center gap-0.5 rounded-md bg-segment-bg p-0.5"
              >
                {orderOptions.map(({ value, label, testId }) => (
                  <DirectionButton
                    key={value}
                    active={preferences.sortOrder === value}
                    label={label}
                    onClick={() => updatePreferences(connectionId, { sortOrder: value })}
                    testId={testId}
                  >
                    {value === SORT_ORDER.ASC ? (
                      <ArrowUp className={SMALL_ICON_CLASS} />
                    ) : (
                      <ArrowDown className={SMALL_ICON_CLASS} />
                    )}
                  </DirectionButton>
                ))}
              </div>
            </div>
            <div
              role="group"
              aria-labelledby={fieldLabelId}
              className="mt-2 grid grid-cols-2 gap-1 rounded-lg bg-segment-bg p-1"
            >
              {fieldOptions.map(({ value, label, testId }) => (
                <SortOptionButton
                  key={value}
                  active={activeSortBy === value}
                  label={label}
                  onClick={() => updatePreferences(connectionId, { sortBy: value })}
                  testId={testId}
                />
              ))}
            </div>
          </section>

          <section>
            <div id={groupLabelId} className="text-xs font-medium text-text">
              {t(($) => $.fileView.groupBy)}
            </div>
            <div
              role="group"
              aria-labelledby={groupLabelId}
              className="mt-2 grid grid-cols-2 gap-1 rounded-lg bg-segment-bg p-1"
            >
              {groupOptions.map(({ value, label, testId }) => (
                <SortOptionButton
                  key={value}
                  active={preferences.groupBy === value}
                  label={label}
                  onClick={() => updatePreferences(connectionId, { groupBy: value })}
                  testId={testId}
                />
              ))}
            </div>
          </section>

          <section>
            <div id={foldersLabelId} className="text-xs font-medium text-text">
              {t(($) => $.fileView.foldersTitle)}
            </div>
            <div
              role="group"
              aria-labelledby={foldersLabelId}
              className="mt-2 flex gap-1 rounded-lg bg-segment-bg p-1"
            >
              {folderOrderOptions.map(({ value, label, testId }) => (
                <SortOptionButton
                  key={value}
                  active={preferences.folderOrder === value}
                  label={label}
                  onClick={() => updatePreferences(connectionId, { folderOrder: value })}
                  testId={testId}
                />
              ))}
            </div>
          </section>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  )
}

export default FileSortControls
