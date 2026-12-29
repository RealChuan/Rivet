import { ChevronDown } from 'lucide-react'
import { Popover as PopoverPrimitive } from 'radix-ui'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Input } from '../../../components/ui/index.js'
import { cn } from '../../../utils/index.js'
import { BUNDLED_FONTS, type FontOption, listFontOptions } from '../utils/font-list.js'

interface FontPickerProps {
  value: string
  onChange: (fontFamily: string) => void
}

/** 系统字体可能有几百个，用带搜索的浮层列表而不是普通 Select。 */
export const FontPicker = ({ value, onChange }: FontPickerProps) => {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [fonts, setFonts] = useState<FontOption[]>(() => [...BUNDLED_FONTS])
  const triggerRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLUListElement>(null)

  useEffect(() => {
    let cancelled = false
    void listFontOptions().then((options) => {
      if (!cancelled) setFonts(options)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen)
    if (!nextOpen) setQuery('')
  }

  const closeAndFocusTrigger = () => {
    handleOpenChange(false)
    triggerRef.current?.focus()
  }

  const handleSelect = (font: string) => {
    onChange(font)
    closeAndFocusTrigger()
  }

  const focusOption = (index: number): void => {
    const options = listRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]')
    if (options === undefined || options.length === 0) return
    options[(index + options.length) % options.length]?.focus()
  }

  const currentLabel = fonts.find((font) => font.family === value)?.label ?? value
  const keyword = query.trim().toLowerCase()
  const visibleFonts = keyword
    ? fonts.filter(
        (font) =>
          font.label.toLowerCase().includes(keyword) || font.family.toLowerCase().includes(keyword),
      )
    : fonts

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={handleOpenChange}>
      <PopoverPrimitive.Trigger asChild>
        <button
          ref={triggerRef}
          type="button"
          data-testid="font-family"
          aria-label={t(($) => $.settings.appearance.fontFamily.label)}
          aria-haspopup="listbox"
          aria-expanded={open}
          className={cn(
            'group w-44 px-3 pr-8 py-2 bg-surface border border-border rounded-md relative',
            'text-text text-left flex items-center justify-between',
            'transition-colors duration-150 hover:border-text-muted focus-visible:outline-none',
            'focus-visible:ring-2 focus-visible:ring-ring text-xs box-border min-h-8.25 m-0',
          )}
        >
          <span className="truncate">{currentLabel}</span>
          <ChevronDown className="size-3 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none transition-transform duration-150 group-data-[state=open]:rotate-180" />
        </button>
      </PopoverPrimitive.Trigger>

      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="start"
          sideOffset={1}
          aria-label={t(($) => $.settings.appearance.fontFamily.label)}
          className="w-60 p-1.5 box-border z-100 bg-glass-bg border border-glass-border rounded-md shadow-dropdown outline-none"
        >
          <Input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                focusOption(0)
              } else if (event.key === 'Escape') {
                event.preventDefault()
                closeAndFocusTrigger()
              }
            }}
            placeholder={t(($) => $.settings.appearance.fontFamily.search)}
            aria-label={t(($) => $.settings.appearance.fontFamily.search)}
            className="min-h-7 py-1 text-xs"
          />
          <ul
            ref={listRef}
            role="listbox"
            aria-label={t(($) => $.settings.appearance.fontFamily.label)}
            className="mt-1.5 max-h-50 overflow-y-auto"
          >
            {visibleFonts.length === 0 ? (
              <li className="px-3 py-2 text-xs text-text-muted">
                {t(($) => $.settings.appearance.fontFamily.empty)}
              </li>
            ) : (
              visibleFonts.map((font, index) => (
                <li key={font.family} role="presentation">
                  <button
                    type="button"
                    role="option"
                    aria-selected={font.family === value}
                    title={font.label}
                    style={{ fontFamily: font.family }}
                    onClick={() => handleSelect(font.family)}
                    onKeyDown={(event) => {
                      if (event.key === 'ArrowDown') {
                        event.preventDefault()
                        focusOption(index + 1)
                      } else if (event.key === 'ArrowUp') {
                        event.preventDefault()
                        focusOption(index - 1)
                      } else if (event.key === 'Home') {
                        event.preventDefault()
                        focusOption(0)
                      } else if (event.key === 'End') {
                        event.preventDefault()
                        focusOption(visibleFonts.length - 1)
                      } else if (event.key === 'Escape') {
                        event.preventDefault()
                        closeAndFocusTrigger()
                      }
                    }}
                    className={cn(
                      'w-full px-3 py-2 text-left text-xs bg-transparent border-none rounded-md transition-colors duration-100',
                      'truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      font.family === value
                        ? 'text-accent font-medium bg-hover'
                        : 'text-text hover:bg-hover',
                    )}
                  >
                    {font.label}
                  </button>
                </li>
              ))
            )}
          </ul>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  )
}

export default FontPicker
