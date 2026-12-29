import { useTranslation } from 'react-i18next'
import { TERMINAL_FONT_SIZE, UI_FONT_SIZE } from '@shared/constants/index.js'
import { Select } from '../../../components/ui/index.js'
import { useUiStore } from '../../../stores/index.js'
import { FontPicker } from './FontPicker.js'
import { SettingsRow } from './SettingsRow.js'

const FONT_SIZE_OPTIONS = Array.from(
  { length: UI_FONT_SIZE.MAX - UI_FONT_SIZE.MIN + 1 },
  (_, index) => {
    const size = String(UI_FONT_SIZE.MIN + index)
    return { label: `${size} px`, value: size }
  },
)

const TERMINAL_FONT_SIZE_OPTIONS = Array.from(
  { length: TERMINAL_FONT_SIZE.MAX - TERMINAL_FONT_SIZE.MIN + 1 },
  (_, index) => {
    const size = String(TERMINAL_FONT_SIZE.MIN + index)
    return { label: `${size} px`, value: size }
  },
)

export const AppearanceSection = () => {
  const { t } = useTranslation()
  const fontFamily = useUiStore((state) => state.fontFamily)
  const setFontFamily = useUiStore((state) => state.setFontFamily)
  const minFontSize = useUiStore((state) => state.minFontSize)
  const setMinFontSize = useUiStore((state) => state.setMinFontSize)
  const terminalFontSize = useUiStore((state) => state.terminalFontSize)
  const setTerminalFontSize = useUiStore((state) => state.setTerminalFontSize)

  return (
    <div className="flex flex-col divide-y divide-border">
      <SettingsRow
        label={t(($) => $.settings.appearance.fontFamily.label)}
        description={t(($) => $.settings.appearance.fontFamily.hint)}
      >
        <FontPicker value={fontFamily} onChange={setFontFamily} />
      </SettingsRow>
      <SettingsRow
        label={t(($) => $.settings.appearance.minFontSize.label)}
        description={t(($) => $.settings.appearance.minFontSize.hint)}
      >
        <Select
          testId="min-font-size"
          ariaLabel={t(($) => $.settings.appearance.minFontSize.label)}
          value={String(minFontSize)}
          onChange={(value) => setMinFontSize(Number.parseInt(value, 10))}
          options={FONT_SIZE_OPTIONS}
          className="w-24 min-h-8 py-1 text-xs"
        />
      </SettingsRow>
      <SettingsRow
        label={t(($) => $.settings.terminalFontSize.label)}
        description={t(($) => $.settings.terminalFontSize.hint)}
      >
        <Select
          testId="terminal-font-size"
          ariaLabel={t(($) => $.settings.terminalFontSize.label)}
          value={String(terminalFontSize)}
          onChange={(value) => setTerminalFontSize(Number.parseInt(value, 10))}
          options={TERMINAL_FONT_SIZE_OPTIONS}
          className="w-24 min-h-8 py-1 text-xs"
        />
      </SettingsRow>
    </div>
  )
}

export default AppearanceSection
