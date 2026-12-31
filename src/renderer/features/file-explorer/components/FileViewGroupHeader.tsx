import { ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '../../../utils/index.js'

interface FileViewGroupHeaderProps {
  label: string
  count: number
  collapsed: boolean
  onToggleGroup: () => void
}

/** 分组视图中每组标题行；整行可点击/键盘折叠，右侧显示该组总条目数。 */
export const FileViewGroupHeader = ({
  label,
  count,
  collapsed,
  onToggleGroup,
}: FileViewGroupHeaderProps) => {
  const { t } = useTranslation()

  return (
    <div
      role="rowheader"
      className="h-full border-b border-border bg-bg-secondary/70"
      aria-expanded={!collapsed}
    >
      <button
        type="button"
        data-testid="group-toggle"
        aria-expanded={!collapsed}
        aria-label={t(($) => $.fileView.groupToggle, { label, count })}
        onClick={(e) => {
          e.stopPropagation()
          onToggleGroup()
        }}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            e.stopPropagation()
            onToggleGroup()
            return
          }
          if ((e.key === 'ArrowLeft' && !collapsed) || (e.key === 'ArrowRight' && collapsed)) {
            e.preventDefault()
            e.stopPropagation()
            onToggleGroup()
          }
        }}
        className={cn(
          'flex size-full items-center gap-1.5 px-3 text-left text-xs font-medium text-text-muted',
          'cursor-pointer bg-transparent border-none transition-colors hover:bg-hover hover:text-text',
          'focus-visible:outline-2 focus-visible:outline-focus-ring focus-visible:-outline-offset-2',
        )}
      >
        <ChevronRight
          aria-hidden="true"
          className={cn(
            'size-3.5 shrink-0 stroke-current stroke-2 transition-transform duration-150',
            !collapsed && 'rotate-90',
          )}
        />
        <span className="min-w-0 truncate">{label}</span>
        <span className="shrink-0 text-2xs font-normal text-text-muted tabular-nums">{count}</span>
      </button>
    </div>
  )
}

export default FileViewGroupHeader
