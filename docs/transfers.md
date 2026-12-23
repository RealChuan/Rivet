# 传输子系统

本文描述传输子系统的边界、状态模型、关键不变量与阅读入口；具体行为以源码和测试为准，文档不复制常量值与实现细节。

## 1. 职责边界

- 传输执行完全在主进程；渲染层只负责发起任务、收集冲突选择、展示队列与操作按钮，不直接触碰流或本地文件。
- 协议无关：执行器只依赖 `FileProvider`（`openRead` / `openWrite` 等）与 `LocalFs` 两个边界，不感知 SFTP/SMB/WebDAV/S3 的差异。
- 入口与组合：
  - 主进程装配：[`src/main/services/transfer/index.ts`](../src/main/services/transfer/index.ts)
  - 任务调度与生命周期：[`src/main/transfer/transfer-service.ts`](../src/main/transfer/transfer-service.ts)
  - 执行器：[`src/main/transfer/executor.ts`](../src/main/transfer/executor.ts)
  - 契约与事件：[`src/shared/contract/transfer.contract.ts`](../src/shared/contract/transfer.contract.ts)、[`src/shared/contract/events.contract.ts`](../src/shared/contract/events.contract.ts)
  - IPC 注册：[`src/main/ipc/transfer.ts`](../src/main/ipc/transfer.ts)

## 2. 任务模型与状态

`TransferTask`（[`src/shared/types/transfer.ts`](../src/shared/types/transfer.ts)）同时描述单文件与单文件夹任务：方向、条目类型、远端/本地路径、冲突策略、进度字段与错误码。状态集合见 [`src/shared/constants/transfer.ts`](../src/shared/constants/transfer.ts)。

```
WAITING ─ 取消 ─→ CANCELLED（移除）
   │
   ▼
RUNNING ─ 完成 ─→ COMPLETED（通知后移除）
   │
   ├─ 失败 ─→ FAILED ─ 重试 ─→ WAITING
   ├─ 暂停（仅下载）─→ PAUSED ─ 继续 ─→ WAITING
   └─ 取消 ─→ CANCELLED（移除）
```

- 状态与移除规则只由 `TransferService` 维护；执行器只返回 `TaskOutcome`（completed / failed / paused / cancelled），不改任务状态。
- 同一 `(sessionId, localPath, remotePath)` 只允许一个任务；入队时去重并返回重复项，由渲染层提示。
- 失败任务保留在列表中供查看与重试，数量有上限；完成、取消、暂停后移除的任务会从列表消失，并在需要时清理本地半成品。系统通知与任务终结事件由服务统一触发。

## 3. 调度、并发与限速

- 两级并发：任务级上传/下载各自独立信号量；文件夹任务内部的子文件另有独立并发槽，避免单个宽目录占满普通文件任务额度。两组参数都在 [`TRANSFER_CONFIG`](../src/shared/constants/transfer.ts) 中定义，并根据设置持久化。
- 文件夹任务有独立准入窗口与扫描并发（目录枚举、本地 `size` 补全、预取窗口），目标是把扫描进度绑定到实际传输速度，防止海量小文件线性堆积内存；实现见 [`src/main/transfer/executor.ts`](../src/main/transfer/executor.ts)。
- 限速按方向共享一份配额：每个数据块在写入前向 [`TransferRateLimiter`](../src/main/transfer/rate-limiter.ts) 预约放行时间，所有并发任务排在同一条时间线上，因此限制的是方向总带宽；`0` 表示不限速，运行中修改立即生效。

## 4. 文件与目录执行

### 单文件

- 上传：向 `FileProvider.openWrite` 写入后 `commit()`；远端临时文件与原子替换由 provider 实现负责。
- 下载：先写本地临时文件，完整成功后再 `rename` 到目标；下载目标与冲突判定见 [`src/main/transfer/conflict.ts`](../src/main/transfer/conflict.ts)，文件名安全校验见 [`src/main/transfer/local-name.ts`](../src/main/transfer/local-name.ts)。
- 数据管道在读写流之间接入限速；SFTP 的读预取策略属于执行器内部优化，不改变协议契约。

### 文件夹任务

- 文件夹任务本身不做整目录搬移，而是展开为若干子文件操作并共享单文件执行路径；父任务维护子文件计数、汇总进度与 `scanCompleted`（扫描结束前 `totalFileCount` 是已发现数量，不代表总数）。
- 目录层级先建目录（上传）或枚举（下载），再按准入窗口登记文件；扫描或任一子文件失败会中止该文件夹任务，已完成子文件的结果保留。
- 下载续传：
  - 首次执行解析并记住最终落盘根目录（`resolvedLocalPath`），之后的暂停继续/重试沿用该目录，不再重新询问冲突；
  - 续传时重扫远端：本地文件已存在且没有半成品视为已完成并跳过，存在半成品则从其已有字节数继续读远端并追加写入；
  - 暂停/取消/失败时，未完成的本地半成品由服务统一回收（[`src/main/transfer/temp-cleanup.ts`](../src/main/transfer/temp-cleanup.ts)）；远端变化不会触发重下。
- 上传方向没有写偏移入口，只支持取消与重试，不支持暂停后续传。

## 5. 暂停、取消与错误

- 每个运行任务持有独立 `AbortController`；暂停与取消都通过 `abort` 打断，执行器用 `signal.reason` 区分（见 [`src/main/transfer/abort-reason.ts`](../src/main/transfer/abort-reason.ts)）：暂停保留本地半成品并返回 `paused`，取消清理并返回 `cancelled`。
- 下载允许暂停（运行中或排队中）；上传只有取消/重试。暂停后的任务再次进入 `WAITING` 等待调度，重试会清零失败任务的进度并重新调度。
- 错误码优先保留 `ProviderError.code`，否则按方向回落到 `UPLOAD_ERROR` / `DOWNLOAD_ERROR`；渲染层只使用任务携带的 `errorCode` 做本地化展示。
- 会话关闭（主动断开或心跳掉线）会清理该会话名下所有任务并中止在途操作；应用退出时由清理流程统一中止任务并串行清理本地半成品（[`src/main/app/lifecycle.ts`](../src/main/app/lifecycle.ts)）。

## 6. 进度与渲染层

- 进度数据流：执行器的流式上报先按固定窗口节流 → 主进程 [`ProgressAggregator`](../src/main/transfer/progress-aggregator.ts) 按任务保留最新快照、按批合并推送并计算滑动窗口速度 → 渲染层 [`useTransferStore`](../src/renderer/features/transfer/stores/transfer.ts) 只合并快照，避免拖累任务列表渲染。
- 状态变化（暂停/继续、任务移除、完成后通知）走独立事件；进度批处理逻辑在 [`transfer-progress-batch.ts`](../src/renderer/features/transfer/stores/transfer-progress-batch.ts)。
- 发起传输与冲突处理在渲染层完成：上传/下载分别收集路径、检查已有文件并通过冲突对话框决定 skip / overwrite / keepBoth，再构造 `TransferTask` 调用 `transfer.add`；入口见 [`use-transfer-actions.ts`](../src/renderer/features/transfer/hooks/use-transfer-actions.ts) 与 [`transfer-task-builder.ts`](../src/renderer/features/transfer/utils/transfer-task-builder.ts)。执行器仍会按任务上的冲突策略做最终兜底判定。
- 队列面板（[`src/renderer/features/transfer/components/QueuePanel.tsx`](../src/renderer/features/transfer/components/QueuePanel.tsx)）只消费 store：任务列表、进度 Map、子操作进度、筛选与并发/限速设置；不直接持有传输逻辑。

## 7. 关键不变量

- 状态所有权唯一：任务状态、取消控制、进度聚合生命周期和临时文件清理由 `TransferService` 收口；执行器不直接改任务、不弹 UI。
- 协议实现差异不得渗入执行器；新增或修改协议只需满足 `FileProvider` 契约（[`src/main/providers/types.ts`](../src/main/providers/types.ts)）。
- 下载的数据完整性依赖“临时文件 + 成功后重命名”，页面可见的目标文件不会出现半成品；暂停保留半成品，取消/失败/移除负责清理。
- 同一方向共享限速配额与两级并发上限，不以单任务为单位绕过配额。
- 冲突决定在入队前由用户确认；执行阶段只按任务携带的策略兜底，不重新询问用户。

## 8. 修改指引与测试

- 改调度、去重、重试、暂停语义：从 [`transfer-service.ts`](../src/main/transfer/transfer-service.ts) 及其测试 [`transfer-service.test.ts`](../src/main/transfer/transfer-service.test.ts) 入手。
- 改单文件/目录执行、续传、冲突兜底：看 [`executor.ts`](../src/main/transfer/executor.ts)、[`conflict.ts`](../src/main/transfer/conflict.ts)、[`temp-cleanup.ts`](../src/main/transfer/temp-cleanup.ts) 及对应测试。
- 改限速、并发、进度节流/聚合：看 [`rate-limiter.ts`](../src/main/transfer/rate-limiter.ts)、[`semaphore.ts`](../src/main/transfer/semaphore.ts)、[`progress-aggregator.ts`](../src/main/transfer/progress-aggregator.ts) 与渲染层 batch 测试。
- 改传输 UI 或事件：看 `src/renderer/features/transfer/` 与契约；类型与常量以 `src/shared/` 为准。
- 常量、错误码和 IPC 结构不在此文档重复维护；以对应源码与测试作为唯一真源。
