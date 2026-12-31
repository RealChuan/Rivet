# 文件协议子系统

本文描述文件协议层的职责边界、分层、关键约束与阅读入口；协议实现细节、字段、常量与错误码以源码和测试为准，文档不复制接口签名。

## 1. 职责边界

- 协议层位于主进程内，对 SFTP、SMB、WebDAV、S3 做统一抽象：远端资源统一表示为条目（`Entry`）与能力快照（`Capabilities`），差异封装在协议实现内部。
- 协议边界是 [`FileProvider`](../src/main/providers/types.ts)；上下层只依赖该接口与共享领域模型（[`src/shared/domain/entry.ts`](../src/shared/domain/entry.ts)）。
- 渲染层只经契约调用协议门面，不接触协议客户端、凭证或本地秘密存储；协议层不感知渲染层 UI、传输调度与本地文件策略（见[架构总览](architecture.md)、[传输子系统](transfers.md)、[文件浏览器](file-explorer.md)）。

## 2. 分层与依赖方向

- 调用链：渲染层 [`src/renderer/api/protocol.ts`](../src/renderer/api/protocol.ts) → IPC 契约 [`protocol.contract.ts`](../src/shared/contract/protocol.contract.ts) → 协议门面 [`protocol-service.ts`](../src/main/protocol/protocol-service.ts) → [`FileProvider`](../src/main/providers/types.ts) 实现；IPC 注册 [`src/main/ipc/protocol.ts`](../src/main/ipc/protocol.ts) 只做校验与转发。
- 协议实现位于 [`src/main/providers/`](../src/main/providers/) 的子目录（`sftp/`、`smb/`、`webdav/`、`s3/`），由 [`registry.ts`](../src/main/providers/registry.ts) 按连接配置构造；新增协议时类型系统会强制补齐注册。
- 协议门面负责会话、请求生命周期、凭证与主机密钥、批量结果以及错误归一化；provider 只负责各自协议的连接与操作。
- 共享契约、领域类型与路径工具留在 `src/shared/`；IPC 边界与渲染层复用的统一模型见 [架构总览](architecture.md)。

## 3. 会话、凭证与主机密钥

- 连接流程：解析凭证（用户输入或主进程安全存储）→ 构造 provider → `connect` → 探活 → 注册会话与会话级凭证。整个连接纳入可取消/超时请求管理；注册只发生在成功路径末尾，迟到或失败的连接会被清理，避免留下无人管理的会话。
- 会话按 `sessionId` 标识，由协议门面持有 `sessionId → provider` 映射与会话状态（如关闭中）。关闭会话时默认在存在活跃传输时拒绝、心跳判死时可强制断开；随后注销会话、清理会话凭证并通知上层清理关联传输与终端。
- 凭证只在主进程流转：密码/私钥口令由主进程从安全存储读取，私钥只保存路径；会话级已解密凭证仅保留在主进程内存中，供终端等主进程能力复用，绝不返回渲染层。
- SFTP 主机密钥校验属于连接安全边界：未知或不匹配的主机密钥会中止并返回结构化错误，只有用户显式确认信任后才写入 known-hosts（见 [`host-key.ts`](../src/main/providers/sftp/host-key.ts)、[`known-hosts.ts`](../src/main/stores/known-hosts.ts) 与 [`hostkey.contract.ts`](../src/shared/contract/hostkey.contract.ts)），不会静默接受。

## 4. 请求、路径与错误语义

- 所有远端操作收口在协议门面的请求生命周期中，统一处理取消与超时（[`request-registry.ts`](../src/main/ipc/request-registry.ts)）；渲染层的 `AbortSignal` 通过 `protocol.cancel` 桥接到主进程。
- 路径统一为规范化的远端绝对路径；协议私有命名空间（WebDAV 基础路径、SMB 共享、S3 桶内前缀）只在 provider 内部映射，不泄漏到上层或持久化数据。入口统一做路径校验与规范化，路径穿越收敛为错误码；源与目标的自包含、冲突等业务校验由调用方在发起操作前完成。
- 错误边界唯一：provider 只抛 `ProviderError`（[`errors.ts`](../src/main/providers/errors.ts)），协议门面统一转换为 `ErrorCode` / `AppError`；渲染层只按错误码翻译文案。批量操作返回逐条失败，不因单条失败丢弃其余结果；取消或中止会中断整批。
- 协议差异通过能力快照与可选 provider 方法表达（如 SFTP 的服务端快速复制/删除与系统信息、S3 的分享直链）；不支持的能力返回 `NOT_SUPPORTED` 或由上层隐藏，调用方不按协议名分支处理文件操作。
- 大文件统一走流式读写：写句柄以 `commit` 提交、`abort` 清理为契约，具备原子重命名能力的协议在提交时替换临时文件；取消或失败后的远端清理异步收敛，不阻塞任务收尾。

## 5. 协议差异与约束

| 协议   | 实现基础                           | 关键特性与约束                                                                                                                                   |
| ------ | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| SFTP   | `ssh2`                             | 主机密钥校验；密码、私钥（含口令）与 SSH agent 认证；支持权限、属主与符号链接语义；部分操作可经服务端 shell 执行，不可用时降级为 `NOT_SUPPORTED` |
| SMB    | `v9u-smb2`（SMB2）                 | 统一路径映射到共享命名空间；大小写不敏感；会话复用与协议限制在 provider 内部消化，不向上层泄漏                                                   |
| WebDAV | HTTP/WebDAV（`undici` + XML 解析） | 密码认证（Basic/Digest）；可配置基础路径与自签证书开关；优先使用服务端复制/移动能力                                                              |
| S3     | AWS SDK（兼容 S3 服务）            | 对象存储没有真实目录与原子重命名：目录是前缀，改名是复制后删除，大文件走 multipart；能力快照标明不支持原子改名与目录实体，支持分享直链           |

协议特有问题与规避策略封装在对应 provider 内；用户可见的已知限制见 README 的 SMB / S3 说明与 provider 源码注释。

## 6. 关键不变量

- 协议差异不进入传输执行器与文件浏览器；新增或修改协议只实现 `FileProvider` 并注册到 provider 工厂。
- 会话、凭证、主机密钥与请求生命周期只由主进程协议门面及其存储管理；渲染层不接触密文、明文秘密或 provider 实例。
- 跨进程入口统一经契约校验；用户可见错误只按 `ErrorCode` 翻译，原始错误信息只进日志。
- 取消与超时统一走请求生命周期，不另起不受追踪的请求；会话注册仅在连接成功后发生。
- 对上层暴露的路径与条目统一使用共享领域模型，协议私有路径格式、编码细节与库对象不出 provider。

## 7. 修改与阅读入口

- 新增或修改协议实现：`src/main/providers/<protocol>/`、[`providers/types.ts`](../src/main/providers/types.ts)、[`providers/registry.ts`](../src/main/providers/registry.ts) 及对应测试。
- 修改协议门面、批量或取消语义：`src/main/protocol/protocol-service.ts`、[`remote-copy.ts`](../src/main/protocol/remote-copy.ts)、[`folder-stats.ts`](../src/main/protocol/folder-stats.ts) 及对应测试。
- 修改 IPC 契约或渲染层桥接：`src/shared/contract/protocol.contract.ts`、`src/main/ipc/protocol.ts`、`src/renderer/api/protocol.ts`。
- 修改主机密钥或凭证流程：`src/main/providers/sftp/host-key.ts`、`src/main/stores/known-hosts.ts`、`src/main/providers/session-credentials.ts`。
- 协议集成测试位于 `src/main/providers/integration/`，默认不进入 `pnpm run verify`，运行方式见 README 开发章节。
