import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_UI_FONT_FAMILY, UI_FONT_SIZE } from '@shared/constants/index.js'
import { useUiStore } from '../stores/index.js'
import { useUiFont } from './use-ui-font.js'

describe('useUiFont', () => {
  beforeEach(() => {
    useUiStore.setState({
      fontFamily: DEFAULT_UI_FONT_FAMILY,
      minFontSize: UI_FONT_SIZE.DEFAULT,
    })
  })

  afterEach(() => {
    document.documentElement.style.removeProperty('--font-sans')
    document.documentElement.style.removeProperty('--ui-font-scale')
  })

  it('writes the font family and scale to the root element', () => {
    useUiStore.setState({ fontFamily: 'Microsoft YaHei', minFontSize: 18 })

    renderHook(() => useUiFont())

    expect(document.documentElement.style.getPropertyValue('--font-sans')).toBe(
      '"Microsoft YaHei", sans-serif',
    )
    expect(document.documentElement.style.getPropertyValue('--ui-font-scale')).toBe('1.5')
  })

  it('scales down when the minimum font size is below the 12px default', () => {
    useUiStore.setState({ minFontSize: UI_FONT_SIZE.MIN })

    renderHook(() => useUiFont())

    expect(document.documentElement.style.getPropertyValue('--ui-font-scale')).toBe(
      String(UI_FONT_SIZE.MIN / UI_FONT_SIZE.DEFAULT),
    )
  })

  it('keeps the default font and unit scale', () => {
    renderHook(() => useUiFont())

    expect(document.documentElement.style.getPropertyValue('--font-sans')).toBe(
      '"Geist Variable", sans-serif',
    )
    expect(document.documentElement.style.getPropertyValue('--ui-font-scale')).toBe('1')
  })
})
