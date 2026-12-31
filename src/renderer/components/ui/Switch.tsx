import { Switch as SwitchPrimitive } from 'radix-ui'

import { cn } from '../../utils/index.js'

interface SwitchProps {
  checked: boolean
  onChange?: (checked: boolean) => void
  disabled?: boolean
  id?: string
  className?: string
  /** 没有可见文字时提供无障碍名 */
  'aria-label'?: string
  'aria-labelledby'?: string
}

export const Switch = ({
  checked,
  onChange,
  disabled,
  id,
  className,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
}: SwitchProps) => (
  <SwitchPrimitive.Root
    id={id}
    checked={checked}
    onCheckedChange={onChange}
    disabled={disabled}
    aria-label={ariaLabel}
    aria-labelledby={ariaLabelledBy}
    className={cn(
      'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border p-0.5',
      'border-border bg-segment-bg transition-colors duration-150',
      'data-[state=checked]:border-accent data-[state=checked]:bg-accent',
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1',
      disabled ? 'cursor-not-allowed opacity-50' : 'cursor-default',
      className,
    )}
  >
    <SwitchPrimitive.Thumb className="block size-3.5 rounded-full bg-white shadow-sm transition-transform duration-150 data-[state=checked]:translate-x-4" />
  </SwitchPrimitive.Root>
)

export default Switch
