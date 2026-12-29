import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { TRANSFER_CONFIG } from '@shared/constants/transfer.js'
import Input from '../../../components/ui/Input.js'
import Select from '../../../components/ui/Select.js'
import { useTransferStore } from '../../transfer/stores/transfer.js'

const CONCURRENCY_OPTIONS = Array.from(
  { length: TRANSFER_CONFIG.MAX_CONCURRENCY - TRANSFER_CONFIG.MIN_CONCURRENCY + 1 },
  (_, index) => {
    const value = String(index + TRANSFER_CONFIG.MIN_CONCURRENCY)
    return { label: value, value }
  },
)

const FOLDER_CONCURRENCY_OPTIONS = Array.from(
  { length: TRANSFER_CONFIG.MAX_FOLDER_CONCURRENCY - TRANSFER_CONFIG.MIN_CONCURRENCY + 1 },
  (_, index) => {
    const value = String(index + TRANSFER_CONFIG.MIN_CONCURRENCY)
    return { label: value, value }
  },
)

/** 界面用 KB/s，设置里存字节/秒。 */
const BYTES_PER_KB = 1024

function toKbText(bytesPerSecond: number): string {
  return String(Math.round(bytesPerSecond / BYTES_PER_KB))
}

/** 空输入等价于「不限速」；非法输入返回 null，由调用方回滚到上次的有效值。 */
function parseKbText(raw: string): number | null {
  const trimmed = raw.trim()
  if (trimmed === '') return TRANSFER_CONFIG.DEFAULT_SPEED_LIMIT

  const kb = Number(trimmed)
  if (!Number.isFinite(kb) || kb < 0) return null
  return Math.min(TRANSFER_CONFIG.MAX_SPEED_LIMIT, Math.round(kb * BYTES_PER_KB))
}

interface SpeedFieldProps {
  testId: string
  label: string
  value: number
  onChange: (bytesPerSecond: number) => void
}

/** 只在失焦/回车/卸载时提交：逐字符上报会把 1024 中间的 1、10、102 当成限速。 */
const SpeedField = ({ testId, label, value, onChange }: SpeedFieldProps) => {
  const rawRef = useRef(toKbText(value))
  const valueRef = useRef(value)
  const onChangeRef = useRef(onChange)

  useEffect(() => {
    valueRef.current = value
    onChangeRef.current = onChange
  })

  useEffect(() => {
    return () => {
      const parsed = parseKbText(rawRef.current)
      if (parsed !== null && parsed !== valueRef.current) onChangeRef.current(parsed)
    }
  }, [])

  const commit = (input: { value: string }): void => {
    const parsed = parseKbText(input.value)
    if (parsed === null) {
      input.value = toKbText(valueRef.current)
      rawRef.current = input.value
      return
    }

    input.value = toKbText(parsed)
    rawRef.current = input.value
    onChangeRef.current(parsed)
  }

  return (
    <div className="relative">
      <Input
        type="number"
        min={0}
        step={1}
        inputMode="numeric"
        data-testid={testId}
        aria-label={label}
        defaultValue={toKbText(value)}
        onInput={(event) => {
          rawRef.current = event.currentTarget.value
        }}
        onBlur={(event) => commit(event.currentTarget)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit(event.currentTarget)
        }}
        className="w-full pl-3 pr-10 text-right text-xs tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
      <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-2xs text-text-muted">
        KB/s
      </span>
    </div>
  )
}

/** 传输分区：按方向分列，每行一个设置，避免逐行重复方向说明。 */
export const TransferSection = () => {
  const { t } = useTranslation()
  const maxUploadConcurrency = useTransferStore((state) => state.maxUploadConcurrency)
  const maxDownloadConcurrency = useTransferStore((state) => state.maxDownloadConcurrency)
  const maxUploadFolderConcurrency = useTransferStore((state) => state.maxUploadFolderConcurrency)
  const maxDownloadFolderConcurrency = useTransferStore(
    (state) => state.maxDownloadFolderConcurrency,
  )
  const maxUploadBytesPerSecond = useTransferStore((state) => state.maxUploadBytesPerSecond)
  const maxDownloadBytesPerSecond = useTransferStore((state) => state.maxDownloadBytesPerSecond)
  const setMaxUploadConcurrency = useTransferStore((state) => state.setMaxUploadConcurrency)
  const setMaxDownloadConcurrency = useTransferStore((state) => state.setMaxDownloadConcurrency)
  const setMaxUploadFolderConcurrency = useTransferStore(
    (state) => state.setMaxUploadFolderConcurrency,
  )
  const setMaxDownloadFolderConcurrency = useTransferStore(
    (state) => state.setMaxDownloadFolderConcurrency,
  )
  const setMaxUploadBytesPerSecond = useTransferStore((state) => state.setMaxUploadBytesPerSecond)
  const setMaxDownloadBytesPerSecond = useTransferStore(
    (state) => state.setMaxDownloadBytesPerSecond,
  )

  const uploadLabel = t(($) => $.transfer.upload)
  const downloadLabel = t(($) => $.transfer.download)
  const concurrencyLabel = t(($) => $.settings.transferGroup.concurrency)
  const folderConcurrencyLabel = t(($) => $.settings.transferGroup.folderConcurrency)
  const speedLabel = t(($) => $.settings.transferGroup.speed)

  return (
    <div className="flex flex-col">
      <div className="grid grid-cols-[minmax(0,1fr)_6rem_6rem] items-center gap-x-3 pt-3 pb-1.5 text-xs text-text-muted">
        <span aria-hidden="true" />
        <span className="px-3">{uploadLabel}</span>
        <span className="px-3">{downloadLabel}</span>
      </div>

      <div className="flex flex-col divide-y divide-border">
        <div className="grid grid-cols-[minmax(0,1fr)_6rem_6rem] items-center gap-x-3 py-3">
          <span className="text-xs text-text">{concurrencyLabel}</span>
          <Select
            testId="upload-concurrency"
            ariaLabel={`${concurrencyLabel} ${uploadLabel}`}
            value={String(maxUploadConcurrency)}
            onChange={(value) => setMaxUploadConcurrency(Number.parseInt(value, 10))}
            options={CONCURRENCY_OPTIONS}
          />
          <Select
            testId="download-concurrency"
            ariaLabel={`${concurrencyLabel} ${downloadLabel}`}
            value={String(maxDownloadConcurrency)}
            onChange={(value) => setMaxDownloadConcurrency(Number.parseInt(value, 10))}
            options={CONCURRENCY_OPTIONS}
          />
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_6rem_6rem] items-center gap-x-3 py-3">
          <span className="text-xs text-text">{folderConcurrencyLabel}</span>
          <Select
            testId="upload-folder-concurrency"
            ariaLabel={`${folderConcurrencyLabel} ${uploadLabel}`}
            value={String(maxUploadFolderConcurrency)}
            onChange={(value) => setMaxUploadFolderConcurrency(Number.parseInt(value, 10))}
            options={FOLDER_CONCURRENCY_OPTIONS}
          />
          <Select
            testId="download-folder-concurrency"
            ariaLabel={`${folderConcurrencyLabel} ${downloadLabel}`}
            value={String(maxDownloadFolderConcurrency)}
            onChange={(value) => setMaxDownloadFolderConcurrency(Number.parseInt(value, 10))}
            options={FOLDER_CONCURRENCY_OPTIONS}
          />
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_6rem_6rem] items-center gap-x-3 py-3">
          <span className="text-xs text-text">{speedLabel}</span>
          <SpeedField
            testId="upload-speed-limit"
            label={`${speedLabel} ${uploadLabel}`}
            value={maxUploadBytesPerSecond}
            onChange={setMaxUploadBytesPerSecond}
          />
          <SpeedField
            testId="download-speed-limit"
            label={`${speedLabel} ${downloadLabel}`}
            value={maxDownloadBytesPerSecond}
            onChange={setMaxDownloadBytesPerSecond}
          />
        </div>
      </div>

      <p className="mt-3 text-xs/relaxed text-text-muted">{t(($) => $.settings.transferNote)}</p>
    </div>
  )
}

export default TransferSection
