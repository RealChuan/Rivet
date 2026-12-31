# 文件浏览器子系统

本文描述文件浏览器的职责边界、模块分工、状态归属与关键不变量；具体行为、接口与常量以源码和测试为准，文档不复制实现细节。

## 1. 职责边界

- 文件浏览器位于 `src/renderer/features/file-explorer/`，负责目录浏览、列表交互与文件操作 UI；不直接访问文件系统或凭证，所有远端读写经 [`src/renderer/api/protocol.ts`](../src/renderer/api/protocol.ts) 的 `protocolApi`。
- 入口与组合：
  - 会话容器 [`FileExplorerContainer.tsx`](../src/renderer/features/file-explorer/components/FileExplorerContainer.tsx)：按会话渲染并保持会话挂载，仅隐藏非活动会话。
  - 每会话组合根 [`FileExplorerArea.tsx`](../src/renderer/features/file-explorer/components/FileExplorerArea.tsx)：组合导航、地址栏、工具栏、列表与状态栏，持有新建文件夹弹窗与传输动作上下文。
  - 目录视图 [`FileView.tsx`](../src/renderer/features/file-explorer/components/FileView.tsx)：负责数据派生管线与视图组合，交互细节委托给 hook。
- 跨功能接缝：
  - 传输通过 [`TransferActionsContext`](../src/renderer/features/file-explorer/contexts/transfer-actions.ts) 注入上传/下载动作。
  - 图片查看、外部播放器、终端分别对接对应功能与 store，文件浏览器不持有其实现。
  - 应用初始化与全局快捷键复用导航命令与目录失效入口，不绕开特性内部状态模型。

## 2. 模块分工

- **components/**：视图组合、列表布局（详细信息/图标）、菜单与对话框组合根；其中 `FileExplorerDialogs` 统一挂载文件操作相关弹窗与右键菜单。
- **hooks/**：目录列表查询、目录筛选/分组/折叠、选择模型、键盘与拖拽交互、导航命令、文件操作编排；hook 只组合状态与动作，纯决策下沉到 `utils/`。
- **utils/**：纯函数（目录条目映射、路径展示名、过滤/排序/分组、复制移动规划、操作失败提示归一化、键入跳转、DOM 数据属性契约等），可直接单测。
- **virtualization/**：列表几何与虚拟行模型，和通用虚拟化 hook（`src/renderer/hooks/use-virtual-rows.ts`）配合。
- **stores/**：跨组件共享的浏览器状态（视图偏好、书签、剪贴板、导航历史）。
- **contexts/**：跨模块注入的动作接口，避免组件直接耦合其他功能。

## 3. 状态归属

| 状态                                               | 归属                                                                       |
| -------------------------------------------------- | -------------------------------------------------------------------------- |
| 目录列表数据与刷新                                 | TanStack Query（经 `useDirectoryList` 统一封装，写操作后失效会话目录缓存） |
| 会话当前路径与操作中状态                           | session store（路径更新统一经目录导航命令）                                |
| 视图偏好（布局、排序、分组、密度、图标大小）与列宽 | view-preferences store（偏好持久化，列宽仅运行期保留）                     |
| 书签                                               | bookmarks store，按连接归属并持久化                                        |
| 文件剪贴板                                         | clipboard store，仅同一会话可粘贴                                          |
| 导航历史                                           | navigation-history store，按连接保存                                       |
| 目录过滤 / 分组折叠                                | 模块级按目录（会话 + 路径）记忆，有容量上限                                |
| 选择、焦点、拖拽、框选、对话框开关                 | 组件 / hook 本地状态，随目录或会话切换清理                                 |
| 隐藏文件显示、地址栏编辑态                         | 全局 UI store                                                              |

## 4. 数据流与关键路径

- **目录展示管线**：查询返回条目后依次经过隐藏文件过滤、名称/类型过滤、排序、分组与折叠，再构建虚拟行并交给布局渲染；选择、键盘、框选、状态栏统计都只针对可见条目。
- **写操作**：单条操作经统一执行器（设置操作中状态、调用协议 API、成功提示并刷新缓存、失败按错误码提示）；批量操作复用共享失败归一化与提示；复制/移动在打开冲突对话框前完成目标目录探测与自包含校验，冲突策略由用户确认后执行。
- **导航**：目录跳转只有一个命令入口，同时更新当前路径并标记目录缓存陈旧；用户输入路径先校验目录存在性，再走同一命令。历史前进/后退、面包屑、书签与快捷键均复用该入口。
- **拖拽**：列表内拖动仅支持目录间移动并在目标冲突时整批拒绝；外部拖入走混合上传；系统文件拖入目录条目时事件继续向上传递，不被内部拖放吞掉。

## 5. 关键不变量

- 目录切换唯一入口是导航命令，不允许在别处只改路径而不标脏缓存。
- 远端目录数据归 TanStack Query，客户端 UI 状态归 Zustand，纯派生逻辑留在 `utils/`；组件只通过 `api/` 调用 IPC。
- 用户可见错误按 `ErrorCode` 翻译，只允许附加受控的服务端错误信息；文件操作错误统一归一化与播报。
- 路径拼接/包含判断统一使用共享路径工具；目录型条目桩用统一构造入口，避免手拼条目。
- 选择模型只认绝对路径；键盘、框选、右键与统计均基于过滤/折叠后的可见集合。
- 列表 DOM 交互契约集中定义与读取，生产者和消费者不各自写裸属性名。
- 新建文件夹对话框由会话层单一持有；工具栏、空状态与右键菜单只发出“打开请求”。
- 弹窗显式接收会话 ID，不读取全局活动会话；虚拟化等通用能力留在渲染层共享，不复制到特性内。

## 6. 修改指引与测试

- 改文件操作/冲突策略：先改 `utils/copy-move-plan.ts`、`utils/file-operation-outcome.ts` 的纯函数与单测，再改对应 hook；新增单条操作复用统一执行器，新增批量操作复用共享失败处理。
- 改键盘、type-ahead 或快捷键：看 `hooks/use-file-list-keyboard.ts`、`utils/list-keyboard.ts` 及对应测试；`FileView` 只负责传入可见文件、选择模型与几何信息。
- 改导航行为：看 `hooks/use-directory-navigation-command.ts`、`use-navigate-to-directory.ts`、`use-navigation-history.ts` 及测试；新增入口直接复用命令。
- 改列表布局或虚拟化：几何与行模型在 `virtualization/`，两种布局只替换单元格渲染并共享拖拽与选中接线。
- 改弹窗或右键菜单：`FileExplorerDialogs` 是组合根，弹窗开关状态在 `useFileListState` / `useFileCopyMove`。
- 测试分层：纯决策与派生逻辑放 `utils/`、`virtualization/` 的单测；状态与交互 hook 用 `renderHook` 或轻量组件测试；组件测试只 mock 边界依赖。统一门禁见 `package.json` 的 `verify`。

## 7. 已知边界

- 所有会话的 `FileView` 保持挂载（仅隐藏非活动会话），后台会话仍会订阅查询与文档级监听；会话规模扩大时再评估按需挂载。
- `TargetFolderDialog` 是独立的迷你目录选择器：复用目录查询、虚拟化、面包屑与新建文件夹流程，但不接入主列表导航命令。
- 部分对话框动作会与 `FileView` 各自实例化同类轻量 hook（如播放、书签、复制路径）；新增共享动作前先确认是否需要收敛为每会话单实例。
