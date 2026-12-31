import type React from 'react'
import { Tooltip as TooltipPrimitive } from 'radix-ui'

interface TooltipProps {
  label: React.ReactNode
  shortcut?: string | undefined
  side?: 'top' | 'right' | 'bottom' | 'left'
  children: React.ReactElement
}

/**
 * 全仓统一提示：延迟出现、玻璃表面、可附带快捷键；触发元素必须能接收 ref。
 * 每个 Tooltip 自带 Provider，避免漏包 Provider 时 Radix 抛错。
 */
export const Tooltip = ({ label, shortcut, side = 'bottom', children }: TooltipProps) => (
  <TooltipPrimitive.Provider delayDuration={450}>
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          sideOffset={6}
          className="z-1100 flex items-center gap-2 rounded-lg border border-glass-border bg-glass-bg px-2.5 py-1.5 text-xs text-text shadow-dropdown"
        >
          <span>{label}</span>
          {shortcut !== undefined && (
            <kbd className="rounded-xs bg-hover px-1 py-0.5 text-2xs text-text-muted">
              {shortcut}
            </kbd>
          )}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  </TooltipPrimitive.Provider>
)

export default Tooltip
