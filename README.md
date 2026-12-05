# Loom 织梦

Windows-first、本地优先的 AI 角色扮演桌面工作台。角色卡、世界书、对话、状态和记忆全部写入本机 SQLite；模型请求由 Electron 主进程发起，API Key 使用系统 `safeStorage` 加密，渲染进程永远拿不到明文。

![Loom 织梦主界面](docs/screenshot.png)

## v1.1 更新

- **错误契约**：主进程统一返回 `{ ok, data } | { ok, error }`，渲染端按 `code` 映射中文文案；错误提示不再自动消失，可展开详情、复制原文。
- **两种界面密度**：顶栏可切换「简洁 / 详细」。简洁模式只给预设与白话滑杆，底层写的是同一批参数；详细模式解锁全部原始参数。
- **首次引导**：四步（密度 → 模型 → 角色 → 第一句），只在新装的库上出现；老库自动迁移为详细模式且不再打扰。
- **五套色板**：深空（默认）/ 暗夜蓝 / 暖灰 / 纸白 / 青瓷；`data-theme` 管色板、`data-tone` 管明暗，跟随系统时自动选深浅。
- **行为模块（Skill）**：可复用的「怎么写」规则，存在 SQLite（不做 SKILL.md 双写）；支持版本与回滚、按角色绑定、关键词预选、`SKILL.md` 导入/导出。
- **蒸馏工坊**：长文本 → 切块 → 可选翻译（支持术语表）→ 多角色提炼（别名合并）→ 逐个生成角色卡。切块按所选模型的上下文自适应（8K 模型约 4.5k 字/块，32K 到 12k 字上限），并优先在章节 / 场景分隔处断开；**全文一次跑完，不需要手动选段**，跨块角色名册保证同一个人只出一张卡。Stepper 实时反映管线，日志逐块滚动（`使用 [模型] 正在翻译第 12/72 块…`），结果可勾选后批量入库或批量导出。
- **工坊**：去处（外部站点）、精选（已有角色）、生成（模板角色卡）、蒸馏（长文管线）、导入五个标签；旧「生成 → 从文本蒸馏」入口已迁到「蒸馏」。
- **首次启动**：开屏动画播完后强制弹出新手引导，必须显式选择「简洁 / 详细」才放行。
- **模型接入**：新增 Anthropic Messages API 与 Google Gemini，密钥头与端点按 provider 分派。

## 界面

都是真机截图（Electron 1400×900，DPR 2），跑在隔离的测试档案上，不碰你的真实数据。

| 主聊天 | 状态面板 |
| --- | --- |
| ![主聊天](docs/shots/02-chat.png) | ![状态面板](docs/shots/04-state.png) |
| **世界书** | **角色卡编辑器** |
| ![世界书](docs/shots/03-worldbook.png) | ![角色卡编辑器](docs/shots/05-character-editor.png) |
| **设置 · 模型** | **设置 · 提示词** |
| ![设置模型](docs/shots/06-settings-models.png) | ![设置提示词](docs/shots/07-settings-prompts.png) |
| **工坊** | **蒸馏 · 配置** |
| ![工坊](docs/shots/08-workshop.png) | ![蒸馏配置](docs/shots/09-distill-config.png) |
| **蒸馏 · 运行中** | **蒸馏 · 结果** |
| ![蒸馏运行](docs/shots/10-distill-running.png) | ![蒸馏结果](docs/shots/11-distill-result.png) |

![新手引导](docs/shots/01-onboarding.png)

## 目录

- [界面](#界面)
- [功能](#功能)
- [快速开始](#快速开始)
- [模型接入](#模型接入)
- [使用流程](#使用流程)
- [项目结构](#项目结构)
- [数据、安全与隐私](#数据安全与隐私)
- [数据库 Schema](#数据库-schema)
- [分支与消息模型](#分支与消息模型)
- [提示词管线](#提示词管线)
- [角色卡与世界书兼容](#角色卡与世界书兼容)
- [动画规范](#动画规范)
- [打包](#打包)
- [浏览器预览](#浏览器预览)
- [已知限制](#已知限制)
- [验证记录](#验证记录)

## 功能

### 对话与时间线

- 流式正文输出，渲染端按 90ms 批量刷新，长回复不触发整页重渲染。
- 重新生成会创建兄弟节点，不覆盖原回复；编辑消息只改当前节点。
- 从任意消息创建分支会话，或直接切换当前叶节点。
- 自动保存、消息级删除、删除到某条消息、复制、继续生成。
- OOC / IC 模式；`[OOC]` 或 `[IC]` 标签会被识别并在请求中剥离。
- 「本轮临时指令」只进入下一次请求，不写入历史，发送后自动清空。
- 每轮回复结束后，可选地发起两个**独立请求**更新固定状态与长期记忆，失败不会影响正文。

### 角色与设定

- 全屏角色卡编辑器：身份、外貌、性格、语气、背景、场景、目标、秘密、禁忌、示例对话、备选开场白。
- SillyTavern PNG 角色卡导入（解析 `chara` tEXt 块）、SillyTavern v2 JSON 导入/导出。
- 世界书条目：主/次关键词、注入位置、优先级、排序、常驻、启用、大小写敏感。
- SillyTavern 世界书 JSON 导入/导出，保留 position / priority / keywords。
- 用户人设：名字、身份、外貌、关系、角色已知信息、边界；可绑定会话或设为默认。
- 固定游戏状态：时间、地点、在场角色、好感度、任务、物品、未解线索、标记；表单或 JSON 编辑。
- 长期记忆：摘要 / 事实 / 线索 / 固定记忆，重要性、置顶、检索、手动或 AI 整理。

### 提示词与模型

- 完全可编辑、可拖拽排序的提示词层，预览与真正发出的请求使用**同一个 builder**。
- 精确预览：逐层内容、tokens、最终 messages、世界书命中、上下文占用。
- 内置「完整版 · DeepSeek」与「精简版 · Ollama」预设，可复制、重置、另存。
- 模型接入：Ollama（原生 `/api/chat`）、OpenAI 兼容（`/v1/chat/completions`，含 DeepSeek / LM Studio / llama.cpp）、Anthropic Messages API、Google Gemini（`streamGenerateContent`）。
- 每个模型独立配置上下文长度、温度、top_p、repeat penalty、最大输出、Ollama `num_ctx`。
- API Key 只在主进程解密；界面上只显示「已保存 / 未保存」。

### 界面与可访问性

- 无边框窗口、自定义标题栏、左侧工作台抽屉、右侧检查器抽屉。
- 会话 / 角色 / 世界书三栏工作台；角色、世界书、状态、记忆、行为模块、提示词六个检查器标签。
- 长列表使用 `@tanstack/react-virtual`；消息行只在接近底部时自动跟随。
- 所有动画只使用 `transform` / `opacity`；抽屉 240ms、消息 160ms、Toast 180ms。
- 「平滑 / 标准 / 关闭」三档动画；同时尊重系统 `prefers-reduced-motion`。
- 空状态、加载骨架、流式中断、请求失败和重试都有明确反馈。

## 快速开始

### 环境

- Windows 10/11 x64（当前主要目标）
- Node.js >= 20（建议 22 LTS）
- npm >= 10
- 可选：Ollama（本地模型）或其他 OpenAI-compatible 服务

### 安装与开发

```bash
npm install
npm run dev
```

`npm run dev` 会先编译 Electron 主进程，再同时启动 Vite（5173）和 Electron。首次运行是空库：只有内置提示词预设，没有角色、会话、世界书、人设、模型或行为模块，窗口会直接进入四步首次引导。

> `better-sqlite3` 是原生模块。`postinstall` 会先尝试下载对应 Electron ABI 的官方预编译二进制；只有预编译不存在时才回退到 `electron-builder install-app-deps` 源码编译（后者需要 Python 3 与 MSVC Build Tools）。若公司网络拦截 Electron 下载，可先设置镜像：
>
> ```powershell
> $env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"
> npm install
> ```

### 生产构建

```bash
npm run build
npm start
```

`npm run build` 依次执行：完整 TypeScript 类型检查 → Vite 渲染端构建 → Electron 主进程 `tsc`。产物在 `dist/` 与 `dist-electron/`。

### Windows 安装包

```bash
npm run dist:win
```

输出 `release/Loom-1.1.0-Setup.exe`（NSIS，x64，可选安装目录、桌面与开始菜单快捷方式）与 `release/Loom-1.1.0-win64.zip`（免安装）。仅生成未打包目录可用：

```bash
npm run dist:dir
```

当前配置默认生成**未签名**安装包：

- `npmRebuild: false`：直接使用 `postinstall` 已准备好的原生二进制，避免打包机再次要求 Python / MSVC。
- `signAndEditExecutable: false`：避免 electron-builder 解压 `winCodeSign` 时要求 Windows 符号链接权限；NSIS 安装器图标仍来自 `build/icon.ico`，窗口与任务栏图标由主进程显式设置。代价是 `Loom.exe` 的文件属性仍显示 Electron 的版本信息，正式发行时建议配置代码签名并移除此项。
- 若 `makensis` 报 `Unable to create temporary file!`，把 `TMP` / `TEMP` 指向一个可写目录后重试。

## 模型接入

在「设置 → 模型」中新增配置。每个配置可以单独测试连接、设为当前模型。

| 提供商 | Base URL 示例 | 说明 |
| --- | --- | --- |
| Ollama | `http://127.0.0.1:11434` | 走 `/api/chat` 流式接口；`num_ctx` 单独传给 Ollama。 |
| DeepSeek | `https://api.deepseek.com/v1` | OpenAI-compatible `/chat/completions`。 |
| LM Studio | `http://127.0.0.1:1234/v1` | 先在 LM Studio 中启动 Local Server。 |
| llama.cpp | `http://127.0.0.1:8080/v1` | `llama-server` 的 OpenAI-compatible 端点。 |
| 自定义 | 任意兼容端点 | 可填自建网关、vLLM、OneAPI 等。 |

建议：

- 本地 7B 模型把上下文设为 8K，最大输出 768–1024，使用「精简版 · Ollama」预设。
- DeepSeek 等 64K 模型可使用「完整版 · DeepSeek」，最大输出 2048–4096。
- `temperature` 0.7–0.95；`repeat_penalty` 1.05–1.15。过高的重复惩罚会让角色语气变得机械。
- 如果本地模型频繁截断，先降低「最大输出」或提高 `num_ctx`；Loom 会把结束原因展示在消息错误条中。

## 使用流程

1. 打开应用，首次运行是空库；按引导导入或创建角色卡，也可以点击左上角「工作台」导入 PNG/JSON 角色卡。
2. 在「设置 → 模型」添加模型并设为当前；顶部模型徽章会显示连接状态。
3. 在输入框写动作或对白，Enter 发送，Shift+Enter 换行。
4. 右侧「状态」「记忆」可按需手动编辑，或打开自动更新让每轮回复后独立整理。
5. 右侧「提示词」实时查看精确请求；「完整预览」可逐层核对世界书命中与最终 messages。
6. 重新生成、分支、编辑或删除消息都在消息悬停操作条中。
7. 「分支树」展示所有兄弟节点和当前路径；切换叶节点不会删除任何旧消息。

## 项目结构

```text
E:\awe
├─ electron/
│  ├─ main.ts            # 无边框窗口、loom-asset:// 协议、安全策略
│  ├─ preload.ts         # contextBridge 暴露的最小 RoleplayApi
│  ├─ ipc.ts             # 所有 IPC handler；流式发送、状态/记忆独立请求
│  ├─ db.ts              # SQLite schema、迁移、内置预设、CRUD
│  ├─ prompt.ts          # 提示词分层、世界书命中、历史裁剪、OOC
│  ├─ models.ts          # Ollama / OpenAI-compatible 适配器与连接测试
│  ├─ sillytavern.ts     # PNG tEXt、v2 JSON、世界书导入导出
│  ├─ secrets.ts         # safeStorage API Key 加密
│  ├─ tokens.ts          # 中英文混合 token 估算
│  └─ paths.ts           # 数据目录与资源路径校验
├─ shared/
│  ├─ types.ts           # 主进程 / preload / 渲染端共享契约
│  ├─ constants.ts       # 默认设置、预览用示例角色/世界书、枚举元数据
│  └─ promptPresets.ts   # 内置预设、状态/记忆/续写模板
├─ src/
│  ├─ App.tsx            # 启动、快捷键、全局布局
│  ├─ store/useStore.ts  # Zustand 状态机、流式批处理、所有动作
│  ├─ lib/mock.ts        # 浏览器预览用内存 API（复用共享提示词 builder）
│  ├─ lib/utils.ts
│  ├─ components/        # 顶栏、抽屉、消息、编辑器、设置、弹窗
│  ├─ styles.css         # 设计变量、基础布局、消息与输入框
│  └─ styles-panels.css  # 检查器、编辑器、设置与弹窗
├─ build/
│  ├─ icon.png           # 512×512 应用图标
│  └─ icon.ico           # 多尺寸 Windows 图标
├─ docs/
│  ├─ shots/             # 11 张真机功能截图（README 画廊）
│  └─ screenshot.png     # 主界面封面图
├─ tools/
│  ├─ install-native.mjs # 优先安装 better-sqlite3 Electron 预编译包
│  ├─ mock-model.mjs     # 本地假模型（OpenAI 兼容），供截图与离线自测
│  ├─ shots.mjs          # CDP 自动化：种数据 → 点页面 → 截图
│  └─ make-icon.py       # 可重复生成 PNG / ICO 图标
├─ public/icon.png       # 浏览器预览 favicon
├─ index.html            # CSP、字体与挂载点
├─ electron-builder.yml  # NSIS / mac / linux 打包配置
├─ vite.config.ts
├─ tsconfig.json
├─ tsconfig.electron.json
└─ package.json
```

## 数据、安全与隐私

### 数据位置

| 内容 | 路径 |
| --- | --- |
| 数据库 | `%APPDATA%\Loom\loom.db` |
| 头像与导入资源 | `%APPDATA%\Loom\assets\` |
| 日志 | `%APPDATA%\Loom\logs\`（如启用） |
| 开发测试数据 | 可用 `--user-data-dir=<dir>` 覆盖 |

应用内「设置 → 数据」可直接复制路径或打开目录。备份时复制整个 `%APPDATA%\Loom` 即可。

### 安全边界

- `contextIsolation: true`、`nodeIntegration: false`、`sandbox: true`、`webviewTag: false`。
- 渲染端只能调用 preload 暴露的白名单方法；没有任意文件系统或 shell 访问。
- API Key 使用 Electron `safeStorage`（Windows DPAPI）加密，数据库中只保存密文。
- `getModel` 永远不返回明文 Key；只有主进程的请求适配器读取密文并解密。
- 头像通过自定义 `loom-asset://` 协议读取，并校验路径必须位于 `assets` 目录内，阻止路径穿越。
- 外部链接交给系统浏览器；窗口内不允许打开新窗口。
- CSP 默认 `default-src 'self'`，只允许内联样式与本地资源。

## 数据库 Schema

启用 `journal_mode = WAL`、`foreign_keys = ON`，通过 `PRAGMA user_version` 迁移。

```sql
meta(key PK, value)
settings(key PK, value_json)
characters(id PK, name, avatar_path, worldbook_id, default_model_id,
           data_json, card_json, created_at, updated_at)
personas(id PK, name, is_default, data_json, created_at, updated_at)
worldbooks(id PK, name, description, source, created_at, updated_at)
worldbook_entries(id PK, worldbook_id FK CASCADE, keywords_json,
                  secondary_keywords_json, priority, position, constant,
                  content, enabled, sort_order, case_sensitive,
                  created_at, updated_at)
model_configs(id PK, name, provider, base_url, api_key_encrypted, model,
              context_length, temperature, top_p, repeat_penalty,
              max_tokens, num_ctx, last_test_json, created_at, updated_at)
prompt_presets(id PK, name, description, target, is_builtin,
               max_world_entries, data_json, updated_at)
chats(id PK, title, character_id FK CASCADE, persona_id FK SET NULL,
      model_id FK SET NULL, preset_id, scene, active_leaf_id,
      branch_of_chat_id, branch_from_message_id, created_at, updated_at)
messages(id PK, chat_id FK CASCADE, parent_id, role, content,
         meta_json, created_at)
chat_states(chat_id PK FK CASCADE, data_json, updated_at)
memories(id PK, chat_id FK CASCADE, kind, content, importance,
         pinned, turn, created_at, updated_at)
```

`data_json` / `meta_json` 用于向前兼容地扩展角色卡、消息元数据和状态结构；固定查询字段仍然单独建列并加索引。

## 分支与消息模型

每条消息都有 `parent_id`，一条会话是一棵消息树，而不是线性数组。

- `chats.active_leaf_id` 指向当前显示的叶节点。
- 渲染路径 = 从叶节点沿 `parent_id` 回溯到根，再反转。
- 重新生成：以最后一条用户消息为父节点，插入新的 assistant 兄弟节点，并把 `active_leaf_id` 切到新节点。
- 编辑消息：只改当前节点内容；后续节点不自动重写。
- 从某条消息分支：复制根到该消息的路径到新会话，设置 `branch_of_chat_id` 与 `branch_from_message_id`。
- 切换分支：只改 `active_leaf_id`，不删除任何分支。

## 提示词管线

`electron/prompt.ts` 是唯一的提示词组装入口；`chats:preview` 与 `chats:send` 都调用它。发送时先构造预览，再把同一份 `preview.messages` 交给适配器，因此「预览」与「实际请求」不会漂移。

默认十层（可在「设置 → 提示词」中增删、改名、拖动排序）：

1. 系统规则
2. 内容模式
3. 角色卡
4. 用户人设
5. 世界书（仅命中条目）
6. 当前状态
7. 长期记忆
8. 对话历史
9. 本轮临时指令（不持久化）
10. 输出约束 / 角色专属提示

世界书命中规则：

- 主关键词任一命中，或条目为「常驻」。
- 配置了次关键词时，次关键词也必须命中。
- 按优先级降序、`order` 升序取前 `maxWorldEntries` 条。
- 大小写敏感可按条目开启。
- 命中条目与 token 估算在右侧「提示词」和完整预览中列出。

状态 / 记忆 / 摘要请求通过独立模板构造，不混入正文请求；失败只会 toast，不会破坏已有状态。

## 角色卡与世界书兼容

### SillyTavern PNG

- 读取 PNG 的 `tEXt` / `iTXt` 块，查找 `chara`（兼容 base64 编码的 v2 JSON）。
- 映射 name、description、personality、scenario、first_mes、mes_example、creator_notes、tags、alternate_greetings 等字段。
- 内嵌 `character_book` 会作为独立世界书导入，并自动绑定角色。
- 原始 JSON 保存在 `characters.card_json`，导出时可还原。
- 头像写入 `%APPDATA%\Loom\assets`，不会修改原文件。

### SillyTavern JSON

- 支持 v2 角色卡 JSON 与独立世界书 JSON。
- 世界书兼容 `entries` 对象/数组、`keys`、`secondary_keys`、`position`、`priority`、`insertion_order`、`constant`、`case_sensitive` 等常见字段。
- 导出为 SillyTavern 可再次导入的 JSON；PNG 头像不会写回导出 JSON。

## 动画规范

| 元素 | 时长 | 缓动 |
| --- | --- | --- |
| 左右抽屉 | 240ms | `ease-out` / cubic-bezier |
| 消息入场 | 160ms | `cubic-bezier(0.22, 1, 0.36, 1)` |
| Toast | 180ms | ease-out |
| 流式批量刷新 | 90ms | 渲染端合并 |

- 只改变 `transform` 与 `opacity`，不触发布局。
- 历史消息使用 `initial={false}` / 不重复播放入场。
- 「关闭」模式把时长压到 0；系统 `prefers-reduced-motion` 也会强制关闭。
- 消息列表虚拟化，只有可视窗口附近的行进入 DOM。

## 打包

`electron-builder.yml` 已配置：

- `appId: com.loom.roleplay`，`productName: Loom`
- Windows NSIS x64，非 oneClick，可选择安装目录
- Windows `zip` x64 免安装包（解压即用，不含安装器）
- `asarUnpack: "**/*.node"`，确保 `better-sqlite3` 原生模块可加载
- `extraResources` 复制 `build/`（图标等）
- 图标：`build/icon.ico`（Windows）、`build/icon.png`（Linux）
- macOS dmg 与 Linux AppImage 配置已预留，但当前主要在 Windows 验证

```bash
npm run dist:win        # 安装包 + 免安装 zip
npm run dist:win:zip    # 只出免安装 zip
```

「出厂纯净」约束：

- 应用数据只写 `%APPDATA%\Loom`（SQLite、截图、导出），安装包内不带任何数据库、缓存或测试角色。
- 首次启动的判定来自 `settings.onboardingDone`，空库时默认 `false`，所以新包一定会走「开屏动画 → 新手引导」。
- 测试新包前先删掉旧数据目录，否则看到的是上一轮的角色与设置。

## 浏览器预览

没有 Electron 时，`src/lib/mock.ts` 提供内存版 API，便于快速查看 UI：

```bash
npm run dev:web
# http://localhost:5173
```

预览模式使用相同的 React 组件、Zustand store 和共享提示词 builder，但没有 SQLite、没有真实模型请求；刷新后数据重置。标题栏会显示 `WEB PREVIEW`。

## 已知限制

- 当前只在 Windows x64 完整验证；macOS / Linux 需要补图标（`icon.icns`）和签名流程。
- 默认安装包未签名：Windows SmartScreen 会提示未知发布者；`Loom.exe` 的文件属性显示 Electron 而不是 Loom，正式发行需配置代码签名。
- token 数为中英文混合估算，不调用模型 tokenizer；用于容量判断而非精确计费。
- 世界书关键词匹配是字符串包含，不支持正则或 SillyTavern 的全部高级扫描模式。
- 导入超大的 SillyTavern 世界书时，首次写入可能短暂阻塞主进程。
- 未实现多语言 UI；界面文案为简体中文。
- 自动状态 / 记忆更新依赖当前模型遵循 JSON 模板；解析失败时会保留旧数据并提示。
- 未实现云同步、多人协作或移动端。

## 验证记录

本机验证（Windows，Node 24/26，Electron 33.4.11）：

- `npm run typecheck`：渲染端与主进程均通过。
- `npm run build`：Vite 1978 modules，主进程 `tsc` 通过。
- Electron 真机启动：SQLite 创建、空库种子（仅内置提示词预设）、preload 桥接可用。
- IPC 验证：`bootstrap`、`chats.tree`、`chats.preview`、角色编辑器打开/关闭、世界书面板、分支树、发送消息全部通过；控制台 0 异常。
- 打包验证：`release/win-unpacked/Loom.exe` 可启动，原生 SQLite 从 `app.asar.unpacked` 正确加载；NSIS 安装包已生成。
- 端到端模型验证：用本地假 OpenAI SSE 服务走完真实适配器，11 个 delta 事件、151 字符流式输出、重新生成产生兄弟节点（6 条消息）、从用户消息创建分支（4 条消息）、独立状态请求返回 affection 34、独立记忆请求生成 3 条记忆；临时指令出现在请求中但不写入消息元数据。
- 浏览器验证：右侧五个标签、设置六个页面、世界书编辑器、分支树、发送流式消息均通过。

### v1.1.0（蒸馏工坊重构 / 出厂纯净包）

- `npm run typecheck`：渲染端 + 主进程通过（新增 `DistillWizard`、`character-distill` 重写）。
- `npm run build`：2282 modules，`dist/` 与 `dist-electron/` 更新。
- `npx electron-builder --win nsis zip`：产出 `release/Loom-1.1.0-Setup.exe` 与 `release/Loom-1.1.0-win64.zip`。
- 纯净性检查：`app.asar` 内无 `*.db` / `logs` / `Cache`，`package.json` 版本为 `1.1.0`；`better_sqlite3.node` 位于 `app.asar.unpacked`。
- 首次启动路径：`FirstRunGate` 等到开屏动画结束才挂载引导；引导首步必须点选「简洁 / 详细」才能继续（已去掉静默跳过的关闭按钮）。
- 蒸馏模型调用：`electron/character-distill.ts` 的 `callModel()` 是唯一出口，内部 `streamCompletion()` 复用 `model-adapter`，与聊天共用同一套 Ollama / OpenAI / Anthropic / Gemini 解析。
- 大文本策略：单任务上限 100 万字；块长由 `charsPerChunk(numCtx)` 决定，切点优先落在 `第X章` / `###` / `---` 等章节边界，跨块用 `roster` 累积人名与别名（下一块提示词里带上已知名字，指同一人必须沿用原名），最后再合并一次。

截图：`docs/shots/`（11 张，Electron 1400×900 @DPR 2）。生成方式是真机自动化：`electron . --remote-debugging-port=9261 --user-data-dir=<临时目录>` 起一个隔离档案，`tools/mock-model.mjs` 提供本地假模型，`tools/shots.mjs` 通过 CDP 种数据、点页面、截图——所以图里的聊天和蒸馏结果都是真跑出来的。

## License

MIT。浏览器预览中的示例角色、世界书与文案仅用于演示，可自由替换。
