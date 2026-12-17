# Hippocampus 设计

Hippocampus 是 DSH 的长期记忆模块。它沿用 Ciri 的 Markdown 组织方式和按需披露流程。安装即提供记忆能力，数据从空状态开始，随真实任务逐步积累。

## 数据目录

默认根目录为 `<DSH profile>/data/dsh-hippocampus/`。宿主插件配置 `brainDir` 可指定绝对路径或 `~/` 路径。默认数据按 profile 分开，每个会话通过所在 profile 访问记忆。

```text
<brainDir>/
├── profile.md                        # 可选短画像
└── memory/
    ├── preferences.md               # 跨事务的偏好
    ├── locations.md                 # 原件或业务系统入口
    └── areas/
        ├── work.md                   # 领域背景和长期决定
        └── work/
            └── references/
                └── example.md        # 由 work.md 引用
```

这些是文件组织示例。画像和条目在首次需要保存实际信息时创建。日常使用以用户确认的事实、适用于同类任务的偏好、仍影响行动的决定及已核实的来源为主。更新已有条目优先于另建文件。原件保留在原应用或目录，用链接定位，会话进度和试错留在原会话。编辑走宿主原生文件工具和权限流程。

条目以 `name`、`description` 和可选 `whenToUse` 开头。字段使用单行文本。文件相对于 `memory/` 的路径去掉 `.md` 后就是 ID，例如 `areas/work`。数据格式兼容 Ciri 的同类 Markdown 文件。维护规则见 [hippocampus-memory](../skills/hippocampus-memory/SKILL.md)。

## 渐进式披露

1. Standard 加载 [固定提示词](../prompts/memory.md)。有披露标记且符合长度预算的短画像可随上下文提供。旧版或较长画像通过工具按需读取。
2. 记忆目录从 Markdown 文件头生成，只给出 ID、名称、描述和查阅条件。超过上下文预算时，提供按需查询入口。目录读取只访问文件头，工具按关键词过滤这一层的元数据并分页。
3. 仅在任务需要时读取指定条目的正文。`references/` 中的文本通过条目内链接按需打开，资源路径限于该条目的 `references/`。其他资源沿用宿主工具及权限。

首版设定文件头读取上限为 4 KiB、自动披露画像上限为 2 KiB、目录上下文上限为 6 KiB，工具正文上限为 64 KiB。超出画像或目录预算时切换到按需方式。Markdown 是存储来源，外部编辑在下一次目录查询或上下文组装时可见。

## DSH 接入

| 能力 | 名称 | 职责 |
| --- | --- | --- |
| 工具 | `hippocampus_catalog` | 列出或用关键词查询目录。支持 `query`、`offset` 和 `limit`。 |
| 工具 | `hippocampus_read` | 按 `id` 读正文，按 `id` 和 `reference` 读引用，或传 `profile: true` 读画像。 |
| Skill | `hippocampus-memory` | 按任务查阅，判断信息归属，维护条目和引用。 |

两个工具和入口 Skill 注册到 Standard 预设作用域。没有活跃 Standard 会话时，工具和 Skill 仍可从预设目录发现。工具读取所属 profile 的记忆，不依赖 Standard 会话工作目录。Standard 的固定提示词放在 `prompts/`，动态画像和目录由插件组装。

目录查询和正文读取的工具调用标题都显示为「忆往昔」。

`package.json` 通过 `dsh.orchestrator.module` 指向随包 YAML。模块名等于 npm 包名，角色装配由 Orchestrator 能力模块协议和设置决定。YAML 提供默认关闭的声明模板，角色使用已装配的 Skill 和工具按需读记忆。标准模式的动态上下文由 Hippocampus 管理。

## 项目结构

| 位置 | 职责 |
| --- | --- |
| `src/index.ts`、`src/standard.ts` | Host 入口、配置和 Standard 生命周期接线。 |
| `src/frontmatter.ts`、`src/store.ts` | 文件元数据、目录扫描、按 ID 读取、路径限制。 |
| `src/context.ts`、`src/tools.ts` | 披露预算、提示词组装和 DSH 工具参数。 |
| `client/index.cjs` | 通过 DSH 工具视图插槽显示「忆往昔」，展开时读取调用回执。 |
| `prompts/`、`skills/` | 可独立编辑的常驻提示词及按需加载的入口 Skill。 |
| `test/` | 记忆行为、披露边界和宿主注册验证。 |

首次验收覆盖空目录、短画像与旧画像、普通和嵌套条目、目录预算、引用限制和编辑后的可见性。宿主验收需检查无会话时的预设目录及 Standard 会话中的实际工具调用和 Skill 加载。
