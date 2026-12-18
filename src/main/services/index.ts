export { SessionRegistry } from '../providers/session-registry.js'
export type { SessionHandle } from '../providers/session-registry.js'
export { providerSessionRegistry as sessionRegistry } from '../providers/session-registry.js'
export { SessionManager } from './session-manager.js'
export { transferService } from './transfer/index.js'

import { protocolService } from '../protocol/protocol-service.js'
import { terminalService } from '../terminal/terminal-service.js'
import { SessionManager } from './session-manager.js'
import { transferService } from './transfer/index.js'

protocolService.setHasActiveTasksChecker((sessionId) => transferService.hasActiveTasks(sessionId))

export const sessionManager = new SessionManager({
  disconnect: (sessionId) => protocolService.disconnect(sessionId),
  forceDisconnect: (sessionId) => protocolService.forceDisconnect(sessionId),
  ping: (sessionId, signal) => protocolService.ping(sessionId, signal),
  closeTerminals: (sessionId) => terminalService.closeBySession(sessionId),
})

// 主动断开、心跳掉线都统一走 SessionManager.unregister：清会话、任务、终端并停止空心跳。
protocolService.setSessionClosedHandler((sessionId) => {
  sessionManager.unregister(sessionId)
})

protocolService.setSessionOpenedHandler(() => sessionManager.startHeartbeat())
