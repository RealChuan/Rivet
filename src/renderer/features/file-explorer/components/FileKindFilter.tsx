import { useTranslation } from 'react-i18next'
import { FILE_KIND_ORDER, type FileKind } from '@shared/constants/index.js'
import { isFileKind } from '@shared/utils/index.js'
import { Select } from '../../../components/ui/index.js'
import { fileKindLabelOf } from '../utils/file-kind-label.js'

const ALL_KINDS_VALUE = 'all'

interface FileKindFilterProps {
  value: FileKind | undefined
  onChange: (kind: FileKind | undefined) => void
}

/** 当前目录类型筛选：只作用于已列出的条目，默认全部（不筛选），与名称过滤叠加。 */
export const FileKindFilter = ({ value, onChange }: FileKindFilterProps) => {
  const { t } = useTranslation()
  const options = [
    { value: ALL_KINDS_VALUE, label: t(($) => $.fileExplorerList.allTypes) },
    ...FILE_KIND_ORDER.map((kind) => ({ value: kind, label: fileKindLabelOf(t, kind) })),
  ]

  const handleChange = (next: string) => {
    if (next === ALL_KINDS_VALUE) {
      onChange(undefined)
      return
    }
    if (isFileKind(next)) onChange(next)
  }

  return (
    <Select
      value={value ?? ALL_KINDS_VALUE}
      onChange={handleChange}
      options={options}
      className="h-7 min-h-0 w-32 shrink-0 py-0 pl-2.5 pr-7"
      testId="file-kind-filter"
      ariaLabel={t(($) => $.fileExplorerList.typeFilter)}
    />
  )
}

export default FileKindFilter
