/**
 * 命令快捷键的唯一真源：匹配与展示都由这里派生，避免菜单/提示/处理器各写一套字符串。
 * 不提供自定义按键功能；Mod 在 Windows/Linux 为 Ctrl，在 macOS 为 ⌘。
 */

export const SHORTCUT_BINDINGS = {
  'terminal.toggle': ['Mod+`'],
  'terminal.newTab': ['Mod+Shift+`'],
  'navigate.back': ['Alt+ArrowLeft'],
  'navigate.forward': ['Alt+ArrowRight'],
  'navigate.parent': ['Alt+ArrowUp'],
  'sidebar.toggle': ['Mod+B'],
  'address.edit': ['Mod+L', 'Alt+D'],
  'filter.focus': ['Mod+F'],
  'hidden.toggle': ['Mod+H'],
  'list.refresh': ['F5'],
  'view.details': ['Mod+1'],
  'view.icons': ['Mod+2'],
  'selection.selectAll': ['Mod+A'],
  'selection.copy': ['Mod+C'],
  'selection.cut': ['Mod+X'],
  'selection.paste': ['Mod+V'],
  'selection.copyPath': ['Mod+Shift+C'],
  'selection.toggleFocused': ['Mod+Space', 'Mod+Alt+Space'],
  'list.contextMenu': ['Shift+F10', 'ContextMenu'],
  'file.rename': ['F2'],
  'file.delete': ['Delete'],
} as const satisfies Record<string, readonly string[]>

export type CommandId = keyof typeof SHORTCUT_BINDINGS

export interface ShortcutEvent {
  key: string
  code?: string | undefined
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
  altKey: boolean
}

export type ShortcutPlatform = 'mac' | 'other'

interface ParsedBinding {
  mod: boolean
  alt: boolean
  shift: boolean
  key: string
}

function parseBinding(binding: string): ParsedBinding {
  const parts = binding.split('+')
  const key = parts[parts.length - 1] ?? ''
  return {
    mod: parts.includes('Mod'),
    alt: parts.includes('Alt'),
    shift: parts.includes('Shift'),
    key,
  }
}

function keyMatches(event: ShortcutEvent, token: string): boolean {
  if (token === '`') {
    return event.code === 'Backquote' || event.key === '`' || event.key === '~'
  }
  if (token.toLowerCase() === 'space') {
    return event.code === 'Space' || event.key === ' '
  }
  if (token.length === 1) {
    if (/[a-z]/i.test(token)) return event.key.toLowerCase() === token.toLowerCase()
    return event.key === token || event.code === `Digit${token}`
  }
  return event.key === token
}

/** 修饰键必须精确匹配（不允许多按/少按），避免 Ctrl+Shift+C 同时触发 Ctrl+C。 */
export function matchesBinding(event: ShortcutEvent, binding: string): boolean {
  const parsed = parseBinding(binding)
  const modPressed = event.ctrlKey || event.metaKey
  if (modPressed !== parsed.mod || event.altKey !== parsed.alt || event.shiftKey !== parsed.shift) {
    return false
  }
  return keyMatches(event, parsed.key)
}

export function matchesCommand(event: ShortcutEvent, id: CommandId): boolean {
  return SHORTCUT_BINDINGS[id].some((binding) => matchesBinding(event, binding))
}

export function shortcutsOf(id: CommandId): readonly string[] {
  return SHORTCUT_BINDINGS[id]
}

export function primaryShortcutOf(id: CommandId): string {
  return SHORTCUT_BINDINGS[id][0] ?? ''
}

function detectPlatform(): ShortcutPlatform {
  if (typeof navigator === 'undefined') return 'other'
  return /mac|iphone|ipad|ipod/i.test(navigator.platform) ? 'mac' : 'other'
}

const KEY_LABELS: Record<string, string> = {
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Delete: 'Del',
}

const modLabel = (platform: ShortcutPlatform) => (platform === 'mac' ? '⌘' : 'Ctrl')
const altLabel = (platform: ShortcutPlatform) => (platform === 'mac' ? '⌥' : 'Alt')
const shiftLabel = (platform: ShortcutPlatform) => (platform === 'mac' ? '⇧' : 'Shift')

function keyLabelOf(key: string): string {
  const mapped = KEY_LABELS[key]
  if (mapped !== undefined) return mapped
  if (key === '`') return '`'
  if (key.toLowerCase() === 'space') return 'Space'
  return key.length === 1 ? key.toUpperCase() : key
}

/** 展示用快捷键文本，例如 Ctrl+Shift+C / ⌘+⇧+C / Alt+← / Del。 */
export function formatShortcut(
  binding: string,
  platform: ShortcutPlatform = detectPlatform(),
): string {
  const parsed = parseBinding(binding)
  const parts: string[] = []
  if (parsed.mod) parts.push(modLabel(platform))
  if (parsed.alt) parts.push(altLabel(platform))
  if (parsed.shift) parts.push(shiftLabel(platform))
  parts.push(keyLabelOf(parsed.key))
  return parts.join('+')
}

export function formatCommandShortcut(
  id: CommandId,
  platform: ShortcutPlatform = detectPlatform(),
): string {
  return formatShortcut(primaryShortcutOf(id), platform)
}
