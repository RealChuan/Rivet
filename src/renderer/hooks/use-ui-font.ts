import { useEffect } from 'react'
import { UI_FONT_SIZE } from '@shared/constants/index.js'
import { useUiStore } from '../stores/index.js'
import { buildFontFamilyValue } from '../utils/font.js'

/**
 * 把基础字体与最小字号写到根节点：
 * `--font-sans` 覆盖界面字体，`--ui-font-scale` 驱动字号 token 等比缩放。
 */
export const useUiFont = () => {
  const fontFamily = useUiStore((state) => state.fontFamily)
  const minFontSize = useUiStore((state) => state.minFontSize)

  useEffect(() => {
    const root = document.documentElement
    root.style.setProperty('--font-sans', buildFontFamilyValue(fontFamily))
    root.style.setProperty('--ui-font-scale', String(minFontSize / UI_FONT_SIZE.DEFAULT))
  }, [fontFamily, minFontSize])
}

export default useUiFont
