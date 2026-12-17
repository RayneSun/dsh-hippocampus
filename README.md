# dsh-hippocampus

Hippocampus 为 DeepSeek Harness 提供 Markdown 长期记忆。常用画像和条目用途可以随 Standard 上下文提供，正文和引用由工具按需读取。记忆在实际任务中逐步积累。

## 使用

从源码构建安装包：

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm test
pnpm build
mkdir -p dist
npm pack --pack-destination dist
```

用归档的绝对路径安装到目标 profile，例如 `dsh plugin --profile web add /absolute/path/to/cmjt-dsh-hippocampus-0.1.0.tgz`。开发基线为 DSH `0.3.0-rc.3`。在 Standard 会话中，两个工具和 `hippocampus-memory` Skill 会随预设提供。Orchestrator 用户可在其能力模块设置中选择安装包声明的工具与 Skill。

记忆默认存储在 `<profile>/data/dsh-hippocampus/`。宿主的 `dsh-hippocampus` 插件配置支持 `brainDir`。固定提示词在 [prompts/memory.md](prompts/memory.md)，由宿主插件加载时读取。

详见[设计文档](docs/design.md)和[开发与发版约定](AGENTS.md)。
