import { RadioGroup as RadioGroupPrimitive } from 'radix-ui'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import Button from '../../../components/ui/Button.js'
import { DialogFooter, DialogHeader, GlassDialog } from '../../../components/ui/index.js'
import { cn } from '../../../utils/index.js'

export type CancelScope = 'currentList' | 'currentConnection' | 'all'

const SCOPE_VALUES: CancelScope[] = ['currentList', 'currentConnection', 'all']

interface CancelTransferDialogProps {
  /** 当前展示列表的范围说明，例如“当前连接 · 上传”。 */
  currentListHint: string
  counts: Record<CancelScope, number>
  onClose: () => void
  onConfirm: (scope: CancelScope) => void
}

function resolveDefaultScope(counts: Record<CancelScope, number>): CancelScope {
  return SCOPE_VALUES.find((scope) => counts[scope] > 0) ?? 'currentList'
}

export const CancelTransferDialog = ({
  currentListHint,
  counts,
  onClose,
  onConfirm,
}: CancelTransferDialogProps) => {
  const { t } = useTranslation()
  const [scope, setScope] = useState<CancelScope>(() => resolveDefaultScope(counts))

  const handleScopeChange = (value: string) => {
    if (value === 'currentList' || value === 'currentConnection' || value === 'all') {
      setScope(value)
    }
  }

  const options: { value: CancelScope; label: string; description: string }[] = [
    {
      value: 'currentList',
      label: t(($) => $.transfer.cancelDialog.currentList),
      description: currentListHint,
    },
    {
      value: 'currentConnection',
      label: t(($) => $.transfer.cancelDialog.currentConnection),
      description: t(($) => $.transfer.cancelDialog.currentConnectionHint),
    },
    {
      value: 'all',
      label: t(($) => $.transfer.cancelDialog.all),
      description: t(($) => $.transfer.cancelDialog.allHint),
    },
  ]

  const isEmpty = counts[scope] === 0

  return (
    <GlassDialog open onClose={onClose}>
      <DialogHeader
        title={t(($) => $.transfer.cancelDialog.title)}
        subtitle={t(($) => $.transfer.cancelDialog.subtitle)}
        onClose={onClose}
      />
      <RadioGroupPrimitive.Root
        value={scope}
        onValueChange={handleScopeChange}
        className="flex flex-col gap-2"
      >
        {options.map((option) => (
          <label
            key={option.value}
            className={cn(
              'flex items-start gap-2.5 rounded-lg border p-3 cursor-default transition-colors',
              scope === option.value
                ? 'border-accent bg-accent-light'
                : 'border-border hover:bg-hover',
            )}
          >
            <RadioGroupPrimitive.Item
              value={option.value}
              className={cn(
                'relative mt-0.5 size-4 shrink-0 rounded-full border transition-colors duration-150',
                'border-text-muted/70 bg-transparent data-[state=unchecked]:hover:border-text-muted',
                'data-[state=checked]:border-accent data-[state=checked]:bg-accent',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1',
              )}
            >
              <RadioGroupPrimitive.Indicator className="absolute inset-0 flex items-center justify-center">
                <span className="size-1.5 rounded-full bg-white" />
              </RadioGroupPrimitive.Indicator>
            </RadioGroupPrimitive.Item>
            <span className="min-w-0">
              <span className="block text-sm text-text">{option.label}</span>
              <span className="mt-0.5 block text-xs text-text-muted">{option.description}</span>
            </span>
          </label>
        ))}
      </RadioGroupPrimitive.Root>
      {isEmpty && (
        <p className="mt-3 text-xs text-text-muted">{t(($) => $.transfer.cancelDialog.empty)}</p>
      )}
      <DialogFooter className="mt-5">
        <Button type="button" variant="secondary" onClick={onClose}>
          {t(($) => $.common.action.close)}
        </Button>
        <Button type="button" variant="danger" disabled={isEmpty} onClick={() => onConfirm(scope)}>
          {t(($) => $.transfer.cancelDialog.confirm)}
        </Button>
      </DialogFooter>
    </GlassDialog>
  )
}
