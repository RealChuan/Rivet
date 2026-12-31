import { splitHighlight } from '../utils/highlight.js'

interface HighlightedNameProps {
  name: string
  query?: string | undefined
}

/** 在名称中高亮当前过滤词的命中片段；未过滤时保持单个文本节点。 */
export const HighlightedName = ({ name, query }: HighlightedNameProps) => {
  const segments = splitHighlight(name, query ?? '')
  const hasMatch = segments.some((segment) => segment.match)

  if (!hasMatch) return <span>{name}</span>

  return (
    <span>
      {segments.map((segment, index) =>
        segment.match ? (
          <mark
            key={index}
            className="rounded-xs bg-highlight px-0.5 font-medium text-highlight-text"
          >
            {segment.text}
          </mark>
        ) : (
          segment.text
        ),
      )}
    </span>
  )
}

export default HighlightedName
