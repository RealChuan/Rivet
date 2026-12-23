import type React from 'react'
import { Dialog } from 'radix-ui'
import { DIALOG_SIZE } from '@shared/constants/index.js'
import { useFloatingWindow } from '../../hooks/use-floating-window.js'
import { cn } from '../../utils/index.js'

/** 内容布局：scroll = 内部滚动 + 内边距（表单弹窗默认）；padded = 外层内边距；flush = 内容自行布局。 */
export type FloatingDialogContentLayout = 'scroll' | 'padded' | 'flush'

interface FloatingDialogProps {
  open: boolean
  onClose: () => void
  children: React.ReactNode
  width?: number
  height?: number
  resizable?: boolean
  minWidth?: number
  minHeight?: number
  movable?: boolean
  contentLayout?: FloatingDialogContentLayout
  onKeyDown?: React.KeyboardEventHandler<HTMLDivElement>
}

type FloatingDialogContentProps = Omit<FloatingDialogProps, 'open' | 'onClose'>

const FloatingDialogContent = ({
  children,
  width = DIALOG_SIZE.STANDARD.width,
  height = DIALOG_SIZE.STANDARD.height,
  resizable = false,
  minWidth = DIALOG_SIZE.STANDARD.width,
  minHeight = 280,
  movable = true,
  contentLayout = 'padded',
  onKeyDown,
}: FloatingDialogContentProps) => {
  const {
    dialogRef,
    containerStyle,
    contentStyle,
    isDragging,
    isResizing,
    handleDragPointerDown,
    handleResizePointerDown,
  } = useFloatingWindow({
    initialSize: { width, height },
    minSize: { width: minWidth, height: minHeight },
    resizable,
    movable,
  })

  return (
    <div
      data-testid="floating-dialog-container"
      className="fixed z-50 max-w-[calc(100vw-32px)]"
      style={containerStyle}
    >
      <Dialog.Content
        ref={dialogRef}
        data-layout={contentLayout}
        onPointerDown={movable ? handleDragPointerDown : undefined}
        onKeyDown={onKeyDown}
        onPointerDownOutside={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
        className={cn(
          'relative box-border w-full rounded-xl',
          'bg-glass-bg border border-glass-border shadow-dialog',
          contentLayout === 'scroll' && 'overflow-hidden py-6',
          contentLayout === 'padded' && 'flex flex-col overflow-hidden p-6',
          contentLayout === 'flush' && 'flex flex-col overflow-hidden',
          (isDragging || isResizing) && 'select-none',
        )}
        style={contentStyle}
      >
        {contentLayout === 'scroll' ? (
          <div
            data-testid="floating-dialog-body"
            className="max-h-[calc(100vh-144px)] overflow-x-hidden overflow-y-auto px-6"
          >
            {children}
          </div>
        ) : (
          children
        )}

        {resizable && (
          <div
            data-testid="dialog-resize-handle"
            aria-hidden="true"
            onPointerDown={handleResizePointerDown}
            className={cn(
              'absolute right-1 bottom-1 w-4 h-4 flex items-end justify-end',
              'cursor-nwse-resize text-text-muted/50 hover:text-text-muted transition-colors',
              isResizing && 'text-accent',
            )}
          >
            {/* 两道斜线贴合圆角，避免出现与容器圆角冲突的直角 */}
            <svg viewBox="0 0 8 8" className="w-2.5 h-2.5" fill="none" stroke="currentColor">
              <path d="M7 2.5 2.5 7" strokeWidth="1.2" strokeLinecap="round" />
              <path d="M7 5.25 5.25 7" strokeWidth="1.2" strokeLinecap="round" />
            </svg>
          </div>
        )}
      </Dialog.Content>
    </div>
  )
}

/**
 * 浮窗基础设施：统一 Dialog 语义、遮罩、拖动、缩放、视口夹紧与玻璃表面。
 * `GlassDialog` 是它的标准表单弹窗预设；需要满出血布局或自定义键盘处理的弹窗直接使用本组件。
 */
export const FloatingDialog = ({
  open,
  onClose,
  children,
  ...contentProps
}: FloatingDialogProps) => (
  <Dialog.Root
    open={open}
    onOpenChange={(next) => {
      if (!next) onClose()
    }}
  >
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 bg-overlay z-50" />
      <FloatingDialogContent {...contentProps}>{children}</FloatingDialogContent>
    </Dialog.Portal>
  </Dialog.Root>
)
