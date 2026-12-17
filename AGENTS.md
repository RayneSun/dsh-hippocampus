# Hippocampus 开发约定

- 修改前阅读 [设计文档](docs/design.md)。改动影响使用或部署时，同步更新 README、Skill 和设计文档。
- `src/store.ts` 集中处理 Markdown 读取与路径限制。固定提示词放 `prompts/`，详细用法放入口 Skill。通过 Standard 注册工具和 Skill，由 Orchestrator 按能力模块配置装配。
- 记忆由实际任务逐步积累。用户文件、运行日志、安装配置和凭据不进入公开仓库或发布包。参考项目的行为和协议可复用，复制源码前核对许可证。
- TypeScript 使用 pnpm 管理开发依赖。需要 Python 时使用 uv。GitHub 连接异常时先用现有代理或其他已授权的 GitHub 入口。

## 发版流程

参考 Interaction Core 的 `main`、单包复用和真实宿主验收流程。

1. 同步远端 `main`，审查本次已暂存、未暂存和相关未跟踪文件。核对上一正式版、标签和发布渠道，按变更选定版本并同步文档及发布说明。
2. 运行 `pnpm check`、`pnpm test` 和 `pnpm build`。检查源代码及入包文件，确认只有公开内容。在隔离的 DSH profile 验证 Standard 作用域、工具调用、Skill 加载和记忆披露。核对目标宿主实际版本。
3. 正式包构建后只打包一次。用 `npm pack --pack-destination dist` 把归档放到项目根目录的 `dist/`。核对包内的 `lib/`、`client/`、`prompts/`、`skills/`、`cordis.patch.yml` 和 `orchestrator.module.yml`，记录归档路径和 SHA-256。用该归档安装验收。
4. 提交发布版本并在该提交创建 `v<version>` 标签，推送 `main` 和该标签。GitHub Release 上传验收用的 `.tgz`。已配置且授权发布的 npm 渠道使用同一归档。发布私有 Verdaccio 时，从发布环境读取 registry 配置。
5. 回读 GitHub Release、远端标签和已启用的 npm 渠道，核对精确版本和可用的归档摘要。某渠道失败时保留原始归档，只补发缺失渠道。保留仍被运行环境、回滚或已分享链接引用的旧本地包。
6. 汇报版本、提交、验证范围、发布链接和一句可转发的更新说明。部署按目标环境单独执行。

当前原生验收可以用 `DSH_TEST_CLI=/absolute/path/to/dsh DSH_TEST_ARCHIVE=/absolute/path/to/package.tgz pnpm test` 复现。测试会使用临时 DSH profile 和回环端口。
