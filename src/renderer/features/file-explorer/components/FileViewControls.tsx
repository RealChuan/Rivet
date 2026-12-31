import type React from 'react'
import { ChevronDown, LayoutGrid, List } from 'lucide-react'
import { Popover as PopoverPrimitive } from 'radix-ui'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import {
  FILE_VIEW_LAYOUT,
  ICON_SIZE,
  ROW_DENSITY,
  type FileViewLayout,
  type IconSize,
  type RowDensity,
} from '@shared/constants/index.js'
import { Switch } from '../../../components/ui/index.js'
import { useUiStore } from '../../../stores/index.js'
import { cn } from '../../../utils/index.js'
import {
  selectFileViewPreferences,
  useFileViewPreferencesStore,
} from '../stores/view-preferences.js'

const ICON_CLASS = 'w-4 h-4 stroke-current stroke-2'

const switchButtonClass = (active: boolean): string =>
  cn(
    'flex items-center justify-center shrink-0 rounded-md border-none bg-transparent size-6',
    'transition-colors duration-150',
    'focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:outline-offset-2',
    active
      ? 'bg-surface text-accent shadow-sm ring-1 ring-glass-border'
      : 'text-text-muted hover:bg-hover hover:text-text',
  )

interface ViewButtonProps {
  active: boolean
  label: string
  onClick: () => void
  testId: string
  children: React.ReactNode
}

const ViewButton = ({ active, label, onClick, testId, children }: ViewButtonProps) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    aria-pressed={active}
    data-testid={testId}
    onClick={onClick}
    className={switchButtonClass(active)}
  >
    {children}
  </button>
)

const optionClass = (active: boolean): string =>
  cn(
    'flex items-center justify-center rounded-md text-xs transition-colors duration-150',
    'focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:outline-offset-2',
    active
      ? 'bg-surface text-accent font-medium shadow-sm ring-1 ring-glass-border'
      : 'text-text-muted hover:bg-hover hover:text-text',
  )

interface SegmentButtonProps {
  active: boolean
  label: string
  onClick: () => void
  testId: string
}

const SegmentButton = ({ active, label, onClick, testId }: SegmentButtonProps) => (
  <button
    type="button"
    aria-pressed={active}
    data-testid={testId}
    onClick={onClick}
    className={cn(optionClass(active), 'flex-1 px-2 py-1.5')}
  >
    {label}
  </button>
)

interface LayoutTileProps extends SegmentButtonProps {
  icon: React.ComponentType<{ className?: string }>
}

const LayoutTile = ({ active, label, icon: Icon, onClick, testId }: LayoutTileProps) => (
  <button
    type="button"
    aria-pressed={active}
    data-testid={testId}
    onClick={onClick}
    className={cn(optionClass(active), 'flex-1 flex-col gap-1 p-2')}
  >
    <Icon className={ICON_CLASS} />
    <span>{label}</span>
  </button>
)

interface FileViewControlsProps {
  connectionId: string
}

export const FileViewControls = ({ connectionId }: FileViewControlsProps) => {
  const { t } = useTranslation()
  const layoutLabelId = useId()
  const densityLabelId = useId()
  const iconSizeLabelId = useId()
  const preferences = useFileViewPreferencesStore((state) =>
    selectFileViewPreferences(state, connectionId),
  )
  const updatePreferences = useFileViewPreferencesStore((state) => state.update)
  const showHiddenFiles = useUiStore((state) => state.showHiddenFiles)
  const setShowHiddenFiles = useUiStore((state) => state.setShowHiddenFiles)

  const layoutOptions: {
    value: FileViewLayout
    label: string
    icon: typeof List
    testId: string
  }[] = [
    {
      value: FILE_VIEW_LAYOUT.DETAILS,
      label: t(($) => $.fileView.layoutDetails),
      icon: List,
      testId: 'view-options-layout-details',
    },
    {
      value: FILE_VIEW_LAYOUT.ICONS,
      label: t(($) => $.fileView.layoutIcons),
      icon: LayoutGrid,
      testId: 'view-options-layout-icons',
    },
  ]

  const densityOptions: { value: RowDensity; label: string; testId: string }[] = [
    {
      value: ROW_DENSITY.COMPACT,
      label: t(($) => $.fileView.densityCompact),
      testId: 'view-density-compact',
    },
    {
      value: ROW_DENSITY.STANDARD,
      label: t(($) => $.fileView.densityStandard),
      testId: 'view-density-standard',
    },
    {
      value: ROW_DENSITY.COMFORTABLE,
      label: t(($) => $.fileView.densityComfortable),
      testId: 'view-density-comfortable',
    },
  ]

  const iconSizeOptions: { value: IconSize; label: string; testId: string }[] = [
    {
      value: ICON_SIZE.SMALL,
      label: t(($) => $.fileView.iconSizeSmall),
      testId: 'view-icon-size-small',
    },
    {
      value: ICON_SIZE.MEDIUM,
      label: t(($) => $.fileView.iconSizeMedium),
      testId: 'view-icon-size-medium',
    },
    {
      value: ICON_SIZE.LARGE,
      label: t(($) => $.fileView.iconSizeLarge),
      testId: 'view-icon-size-large',
    },
  ]

  const setLayout = (layout: FileViewLayout) => {
    updatePreferences(connectionId, { layout })
  }

  return (
    <div
      role="group"
      aria-label={t(($) => $.fileView.layout)}
      className="flex items-center gap-0.5 rounded-md bg-segment-bg p-0.5"
    >
      <ViewButton
        active={preferences.layout === FILE_VIEW_LAYOUT.DETAILS}
        label={t(($) => $.fileView.layoutDetails)}
        onClick={() => setLayout(FILE_VIEW_LAYOUT.DETAILS)}
        testId="view-layout-details"
      >
        <List className={ICON_CLASS} />
      </ViewButton>
      <ViewButton
        active={preferences.layout === FILE_VIEW_LAYOUT.ICONS}
        label={t(($) => $.fileView.layoutIcons)}
        onClick={() => setLayout(FILE_VIEW_LAYOUT.ICONS)}
        testId="view-layout-icons"
      >
        <LayoutGrid className={ICON_CLASS} />
      </ViewButton>

      <PopoverPrimitive.Root>
        <PopoverPrimitive.Trigger asChild>
          <button
            type="button"
            aria-label={t(($) => $.fileView.options)}
            title={t(($) => $.fileView.options)}
            data-testid="view-options"
            className={cn(
              switchButtonClass(false),
              'data-[state=open]:bg-surface data-[state=open]:text-accent data-[state=open]:shadow-sm data-[state=open]:ring-1 data-[state=open]:ring-glass-border',
            )}
          >
            <ChevronDown className={ICON_CLASS} />
          </button>
        </PopoverPrimitive.Trigger>
        <PopoverPrimitive.Portal>
          <PopoverPrimitive.Content
            align="end"
            sideOffset={6}
            data-testid="view-options-panel"
            className="w-72 z-1000 flex flex-col gap-3 rounded-lg border border-glass-border bg-glass-bg p-3 shadow-dropdown outline-none animate-menu-in"
          >
            <section>
              <div id={layoutLabelId} className="text-xs font-medium text-text">
                {t(($) => $.fileView.layout)}
              </div>
              <div
                role="group"
                aria-labelledby={layoutLabelId}
                className="mt-2 grid grid-cols-2 gap-1 rounded-lg bg-segment-bg p-1"
              >
                {layoutOptions.map(({ value, label, icon, testId }) => (
                  <LayoutTile
                    key={value}
                    active={preferences.layout === value}
                    label={label}
                    icon={icon}
                    onClick={() => setLayout(value)}
                    testId={testId}
                  />
                ))}
              </div>
            </section>

            {preferences.layout === FILE_VIEW_LAYOUT.DETAILS && (
              <section>
                <div id={densityLabelId} className="text-xs font-medium text-text">
                  {t(($) => $.fileView.listDensity)}
                </div>
                <div
                  role="group"
                  aria-labelledby={densityLabelId}
                  className="mt-2 flex gap-1 rounded-lg bg-segment-bg p-1"
                >
                  {densityOptions.map(({ value, label, testId }) => (
                    <SegmentButton
                      key={value}
                      active={preferences.rowDensity === value}
                      label={label}
                      onClick={() => updatePreferences(connectionId, { rowDensity: value })}
                      testId={testId}
                    />
                  ))}
                </div>
              </section>
            )}

            {preferences.layout === FILE_VIEW_LAYOUT.ICONS && (
              <section>
                <div id={iconSizeLabelId} className="text-xs font-medium text-text">
                  {t(($) => $.fileView.iconSizeTitle)}
                </div>
                <div
                  role="group"
                  aria-labelledby={iconSizeLabelId}
                  className="mt-2 flex gap-1 rounded-lg bg-segment-bg p-1"
                >
                  {iconSizeOptions.map(({ value, label, testId }) => (
                    <SegmentButton
                      key={value}
                      active={preferences.iconSize === value}
                      label={label}
                      onClick={() => updatePreferences(connectionId, { iconSize: value })}
                      testId={testId}
                    />
                  ))}
                </div>
              </section>
            )}

            <div className="border-t border-border pt-3">
              <div className="flex items-center gap-2">
                <span className="flex-1 truncate text-xs text-text">
                  {t(($) => $.fileView.showHidden)}
                </span>
                <kbd className="shrink-0 rounded border border-border bg-segment-bg px-1.5 py-0.5 text-2xs leading-none text-text-muted">
                  Ctrl+H
                </kbd>
                <Switch
                  checked={showHiddenFiles}
                  onChange={setShowHiddenFiles}
                  aria-label={t(($) => $.fileView.showHidden)}
                />
              </div>
            </div>
          </PopoverPrimitive.Content>
        </PopoverPrimitive.Portal>
      </PopoverPrimitive.Root>
    </div>
  )
}

export default FileViewControls
