import type React from 'react'
import { DIALOG_SIZE } from '@shared/constants/index.js'
import { FloatingDialog } from './FloatingDialog.js'

interface GlassDialogProps {
  open: boolean
  onClose: () => void
  children: React.ReactNode
  width?: number
  height?: number
  /** 支持右下角拖拽改变尺寸；开启后内容区由子元素自己滚动 */
  resizable?: boolean
  minWidth?: number
  minHeight?: number
}

/**
 * 标准玻璃弹窗预设：固定/可缩放的表单与信息弹窗。
 * 窗口拖动、缩放、遮罩与主题表面由 `FloatingDialog` 提供，这里只指定表单布局。
 */
export const GlassDialog = ({
  open,
  onClose,
  children,
  width = DIALOG_SIZE.STANDARD.width,
  height = DIALOG_SIZE.STANDARD.height,
  resizable = false,
  minWidth = DIALOG_SIZE.STANDARD.width,
  minHeight = 280,
}: GlassDialogProps) => (
  <FloatingDialog
    open={open}
    onClose={onClose}
    width={width}
    height={height}
    resizable={resizable}
    minWidth={minWidth}
    minHeight={minHeight}
    contentLayout={resizable ? 'padded' : 'scroll'}
  >
    {children}
  </FloatingDialog>
)

export default GlassDialog
