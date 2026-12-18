# Rivet 架构

## 1. 进程边界

- **主进程**：持有窗口、文件系统、SFTP/SMB/WebDAV/S3 连接、传输执行、配置与秘密。只通过契约转发能力，不渲染 UI。
- **preload**：只做 `contextBridge` 暴露类型化 API，不写业务逻辑，不直接访问 Node 能力。
- **渲染进程**：React + Zustand + TanStack Query。远程目录状态归 Query，客户端 UI 状态归 Zustand；不直接读文件系统。
- **shared**：契约、领域类型、常量、纯工具。不得依赖 Electron、Node 专属模块或 React。

## 2. 契约与 IPC

通道真源是共享契约；主进程只有一个注册入口。所有 invoke 返回统一 `Result` 信封，失败带 `AppError`。渲染层只消费 `code`，用户文案按 code 翻译；`message` 只进日志。事件统一 `namespace.method`，只由主进程发往唯一主窗口。

## 3. 协议层

`FileProvider` 是协议边界：连接、列目录、stat、读写、重命名、删除、复制/移动。provider 工厂按协议创建实现，SFTP、SMB、WebDAV 与 S3 不互相感知。请求注册表拥有取消与超时：渲染层取消映射成 `cancel` 请求，超时在主进程收敛为 `REQUEST_TIMEOUT`。

WebDAV 的 HTTP 层固定走 HTTP/1.1（`createDispatcher` 传 `allowH2: false`）。undici@8 默认允许 ALPN 协商 h2，但 h2 在上传请求被 abort 时存在流清理缺陷，可能把发送队列膨胀到 GiB 级并触发主进程 PartitionAlloc OOM（[undici#6187](https://github.com/nodejs/undici/issues/6187)、[undici#6181](https://github.com/nodejs/undici/issues/6181)）；恢复 h2 前需要先确认 undici/Node 已修复该取消路径。

主机密钥是两阶段：`hostVerifier` 只做同步判定；未知/不匹配以 `HOST_KEY_*` 错误返回，渲染层确认后写 known-hosts 并重连。known-hosts 以 `host:port` + 算法为键。

## 4. 传输

任务状态机显式（waiting/running/paused/completed/failed/cancelled）。上传/下载各自有方向信号量，并发上限持久化在设置里；限速按方向共享一份配额，执行器在数据管道上按块预约带宽，与协议无关。进度与速度由主进程聚合后节流推送；渲染层只合并快照。冲突策略在入队/执行前决定，执行器不弹 UI。

暂停只对下载成立：暂停与取消都走 abort，靠 `signal.reason` 区分，暂停保留 `<target>.rivet-download` 半成品，继续时按它的字节数 `openRead({ start })` 并追加写入。文件夹续传靠重扫：已落盘且没有半成品的文件算完成、直接跳过，有半成品的接着传，其余照常下载；目标目录沿用首次解析结果，不再重问冲突，服务器端的变化不触发重下。上传方向尚无写偏移入口，仍只有取消/重试。会话关闭（主动断开或心跳掉线）会连带清理该会话名下的任务。

## 5. 渲染层

`api/` 是唯一允许出现 `window.electronAPI` 的地方；组件只调用 api。目录数据用 `useQuery(['list', sessionId, path])`，失效按 session 批量触发。文件视图是 `FileView` + 列表/宫格，共用固定行高虚拟化与框选。传输队列贴在文件区底部，三态（收起/展开/最大化），可变行高虚拟化按 index 估算高度。终端抽屉按会话维护多个标签，切换只隐藏不卸载以保留回滚缓冲，会话关闭时一并清理。

## 6. 配置与秘密

三份 JSON：设置、连接、known-hosts。统一由 `JsonStore` 读写：zod 校验、300ms 去抖、临时文件 + rename 原子写、损坏备份 `.bak`。秘密只经主进程 `safeStorage`，以 `v1:` 前缀存进连接文件的 `secrets`；不可用时绝不落盘，连接记录派生 `askPasswordOnConnect`。私钥只存路径。

## 7. 窗口与主题

单窗口、单实例（第二次启动只唤起已有窗口）。Windows 11 使用 Window Controls Overlay 以保留 Snap Layouts；macOS 使用隐藏标题栏 + 原生红绿灯；其他平台使用无边框窗口 + 渲染层自绘标题栏。渲染层标题栏只在需要时占位，主题切换同时更新原生主题、overlay 颜色与窗口材质：Windows 11 22H2+ 用 Mica，macOS 13+ 用 vibrancy，其余平台回退不透明背景。只有主窗口的视觉随平台变化，对话框与菜单在所有平台使用同一套实心浮层样式。关闭守卫在主进程：有活跃传输时发 `app.closeRequested`，渲染层取消任务后调 `app.confirmClose`。

## 8. 三条数据流

- **目录读取**：渲染层 query → 契约 → 协议服务 → provider → 结果映射 → query 缓存。
- **传输进度**：执行器 → 进度聚合器（算速度 + 节流）→ 渲染层任务 store。
- **连接与主机密钥**：表单 → `protocol.connect` → hostVerifier → `HOST_KEY_*` 错误 → 确认框 → `hostKey.trust` → 重连。
