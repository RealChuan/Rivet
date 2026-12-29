import { Settings } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SETTINGS_SECTION, type SettingsSection } from '@shared/constants/index.js'
import { Button, GlassDialog } from '../../../components/ui/index.js'
import { cn } from '../../../utils/index.js'
import AppearanceSection from './AppearanceSection.js'
import GeneralSection from './GeneralSection.js'
import MaintenanceSection from './MaintenanceSection.js'
import PlaybackSection from './PlaybackSection.js'
import TransferSection from './TransferSection.js'

interface SettingsDialogProps {
  open: boolean
  onClose: () => void
  section?: SettingsSection | undefined
}

/**
 * 应用设置：左侧分区导航切换内容，内容区独立滚动。
 * 分区条目按内容合并，只有单一项的设置不单独占一个入口；窗口可右下角拉伸。
 */
export const SettingsDialog = ({ open, onClose, section }: SettingsDialogProps) => {
  const { t } = useTranslation()
  const [active, setActive] = useState<SettingsSection>(section ?? SETTINGS_SECTION.GENERAL)
  const contentRef = useRef<HTMLDivElement>(null)

  const sections = [
    { id: SETTINGS_SECTION.GENERAL, label: t(($) => $.settings.general) },
    { id: SETTINGS_SECTION.APPEARANCE, label: t(($) => $.settings.appearance.title) },
    { id: SETTINGS_SECTION.TRANSFER, label: t(($) => $.settings.transfer) },
    { id: SETTINGS_SECTION.PLAYBACK, label: t(($) => $.settings.playback) },
    { id: SETTINGS_SECTION.MAINTENANCE, label: t(($) => $.settings.maintenance) },
  ] as const

  const selectSection = (next: SettingsSection) => {
    setActive(next)
    if (contentRef.current !== null) contentRef.current.scrollTop = 0
  }

  return (
    <GlassDialog
      open={open}
      onClose={onClose}
      resizable
      width={760}
      height={520}
      minWidth={600}
      minHeight={360}
    >
      <div className="flex flex-col h-full min-h-0">
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="size-8 rounded-lg bg-hover flex items-center justify-center shrink-0">
            <Settings className="size-4 stroke-text-muted stroke-2" />
          </div>
          <h2 className="text-base font-semibold text-text">{t(($) => $.settings.title)}</h2>
        </div>

        <div className="mt-4 flex-1 min-h-0 flex gap-4">
          <nav
            aria-label={t(($) => $.settings.title)}
            className="w-32 shrink-0 flex flex-col gap-0.5 overflow-y-auto"
          >
            {sections.map((section) => (
              <button
                key={section.id}
                type="button"
                aria-current={active === section.id ? 'true' : undefined}
                onClick={() => selectSection(section.id)}
                className={cn(
                  'px-2.5 py-2 rounded-md text-left text-xs bg-transparent transition-colors',
                  active === section.id
                    ? 'bg-selected text-accent font-medium'
                    : 'text-text-muted hover:bg-hover hover:text-text',
                )}
              >
                {section.label}
              </button>
            ))}
          </nav>

          <div className="w-px bg-border shrink-0" />

          {/* 给滚动条留位置，gutter 固定避免切换分区时横跳 */}
          <div
            ref={contentRef}
            className="flex-1 min-w-0 overflow-y-auto pl-1 pr-3 scrollbar-gutter-stable"
          >
            {active === SETTINGS_SECTION.GENERAL && <GeneralSection />}
            {active === SETTINGS_SECTION.APPEARANCE && <AppearanceSection />}
            {active === SETTINGS_SECTION.TRANSFER && <TransferSection />}
            {active === SETTINGS_SECTION.PLAYBACK && <PlaybackSection />}
            {active === SETTINGS_SECTION.MAINTENANCE && <MaintenanceSection />}
          </div>
        </div>

        <div className="shrink-0 pt-4 flex justify-end">
          <Button variant="secondary" className="px-3.5 py-1.5 text-xs" onClick={onClose}>
            {t(($) => $.common.action.close)}
          </Button>
        </div>
      </div>
    </GlassDialog>
  )
}

export default SettingsDialog
