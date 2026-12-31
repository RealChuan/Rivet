import { describe, expect, it } from 'vitest'
import {
  formatCommandShortcut,
  formatShortcut,
  matchesCommand,
  primaryShortcutOf,
  type ShortcutEvent,
} from './shortcuts.js'

const event = (overrides: Partial<ShortcutEvent> & Pick<ShortcutEvent, 'key'>): ShortcutEvent => ({
  code: undefined,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...overrides,
})

describe('matchesCommand', () => {
  it('Mod 同时接受 Ctrl 与 Meta，且修饰键必须精确匹配', () => {
    expect(matchesCommand(event({ key: 'c', ctrlKey: true }), 'selection.copy')).toBe(true)
    expect(matchesCommand(event({ key: 'c', metaKey: true }), 'selection.copy')).toBe(true)
    expect(
      matchesCommand(event({ key: 'C', ctrlKey: true, shiftKey: true }), 'selection.copy'),
    ).toBe(false)
    expect(
      matchesCommand(event({ key: 'C', ctrlKey: true, shiftKey: true }), 'selection.copyPath'),
    ).toBe(true)
    expect(matchesCommand(event({ key: 'c', ctrlKey: true, altKey: true }), 'selection.copy')).toBe(
      false,
    )
  })

  it('支持多个绑定（地址栏编辑、焦点切换、右键菜单）', () => {
    expect(matchesCommand(event({ key: 'l', ctrlKey: true }), 'address.edit')).toBe(true)
    expect(matchesCommand(event({ key: 'd', altKey: true }), 'address.edit')).toBe(true)
    expect(
      matchesCommand(event({ key: ' ', code: 'Space', ctrlKey: true }), 'selection.toggleFocused'),
    ).toBe(true)
    expect(
      matchesCommand(
        event({ key: ' ', code: 'Space', ctrlKey: true, altKey: true }),
        'selection.toggleFocused',
      ),
    ).toBe(true)
    expect(matchesCommand(event({ key: 'F10', shiftKey: true }), 'list.contextMenu')).toBe(true)
    expect(matchesCommand(event({ key: 'ContextMenu' }), 'list.contextMenu')).toBe(true)
  })

  it('反引号在 Shift 下按键值会变成 ~，仍按物理键位匹配', () => {
    expect(
      matchesCommand(event({ key: '`', code: 'Backquote', ctrlKey: true }), 'terminal.toggle'),
    ).toBe(true)
    expect(
      matchesCommand(
        event({ key: '~', code: 'Backquote', ctrlKey: true, shiftKey: true }),
        'terminal.newTab',
      ),
    ).toBe(true)
  })

  it('数字与方向键快捷键', () => {
    expect(matchesCommand(event({ key: '1', ctrlKey: true }), 'view.details')).toBe(true)
    expect(matchesCommand(event({ key: 'ArrowUp', altKey: true }), 'navigate.parent')).toBe(true)
    expect(matchesCommand(event({ key: 'ArrowDown', altKey: true }), 'navigate.parent')).toBe(false)
  })
})

describe('formatShortcut', () => {
  it('按平台格式化修饰键与方向键/删除键', () => {
    expect(formatShortcut('Mod+Shift+C', 'other')).toBe('Ctrl+Shift+C')
    expect(formatShortcut('Mod+Alt+Space', 'other')).toBe('Ctrl+Alt+Space')
    expect(formatShortcut('Mod+`', 'other')).toBe('Ctrl+`')
    expect(formatShortcut('Delete', 'other')).toBe('Del')
    expect(formatShortcut('Alt+ArrowLeft', 'other')).toBe('Alt+←')
    expect(formatShortcut('Mod+Shift+C', 'mac')).toBe('⌘+⇧+C')
    expect(formatShortcut('Alt+ArrowUp', 'mac')).toBe('⌥+↑')
  })

  it('命令主绑定用于界面提示', () => {
    expect(primaryShortcutOf('file.rename')).toBe('F2')
    expect(formatCommandShortcut('selection.copyPath', 'other')).toBe('Ctrl+Shift+C')
    expect(formatCommandShortcut('selection.copyPath', 'mac')).toBe('⌘+⇧+C')
  })
})
