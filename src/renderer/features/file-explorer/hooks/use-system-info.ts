import { useQuery } from '@tanstack/react-query'
import type { SystemInfo } from '@shared/types/index.js'
import { protocolApi } from '../../../api/protocol.js'
import { queryKeys } from '../../../api/query-client.js'

/** 系统信息变化慢；面板反复打开时一分钟内复用上次结果。 */
const SYSTEM_INFO_STALE_TIME = 60_000

export interface SystemInfoView {
  info: SystemInfo | null
  isRefreshing: boolean
  failed: boolean
  refresh: () => void
}

/**
 * 面板挂载（即打开）时才探测；缓存、陈旧判断与并发去重交给 TanStack Query，不做轮询。
 */
export function useSystemInfo(sessionId: string): SystemInfoView {
  const query = useQuery({
    queryKey: queryKeys.systemInfo(sessionId),
    queryFn: () => protocolApi.systemInfo(sessionId),
    staleTime: SYSTEM_INFO_STALE_TIME,
    enabled: sessionId.length > 0,
  })

  return {
    info: query.data ?? null,
    isRefreshing: query.isFetching,
    failed: query.isError,
    refresh: () => {
      void query.refetch()
    },
  }
}
