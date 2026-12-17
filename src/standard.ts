import { createRequire } from 'node:module'
import { memoryContext } from './context.ts'
import type { MemoryStore } from './store.ts'
import { createMemoryTools } from './tools.ts'

type Release = () => unknown
type Agent = { ctx: object }
type PromptText = ({ scope, signal }: { scope?: object; signal?: AbortSignal }) => string
type Prompt = { name: string; order: number; interpolate: false; text: PromptText }
type Skill = { name: string; description: string; content: string; source: 'runtime'; invocation: { modelInvocable: true; userInvocable: true } }
type Tool = ReturnType<typeof createMemoryTools>[number]
type Scope = { ctx: StandardHost; dispose(): Promise<void> }

export type StandardHost = {
  profileContext: { dir: string; installAnchor: string }
  agentPresets: {
    acquireScope(id: string): Promise<{ key: object } & AsyncDisposable>
    composedPreset(ctx: object): string | undefined
  }
  agents: { list(): readonly Agent[] }
  logger: { warn(message: string): void }
  tools: { register(tool: Tool): Release; get(name: string, scope: object): unknown }
  skills: { register(skill: Skill): Release }
  systemPrompt: { section(prompt: Prompt): Release; context(prompt: Prompt): Release }
  effect(setup: () => Release, label: string): void
  on(event: 'agent/created', run: (event: { agent: Agent }) => void): Release
  on(event: 'agent/disposed' | 'agent-preset/selected' | 'tools/change', run: () => void): Release
}

type ScopeApi = {
  createScope(ctx: StandardHost, key: object): Scope
  scopeOf(ctx: object): object | undefined
  scopeParentOf(key: object): object | undefined
}

export function registerStandard(host: StandardHost, store: MemoryStore, prompt: string, skill: Skill): Release {
  const api = createRequire(host.profileContext.installAnchor)('@deepseek-ai/dsh-scope') as ScopeApi
  const tools = createMemoryTools(store)
  const mounts = new Map<object, Scope>()
  let stopped = false
  let dirty = false
  let pending: Promise<void> | undefined

  function mount(key: object) {
    if (stopped || mounts.has(key)) return
    const scope = api.createScope(host, key)
    mounts.set(key, scope)
    const { ctx } = scope
    for (const tool of tools) ctx.effect(() => ctx.tools.register(tool), tool.name)
    ctx.effect(() => ctx.skills.register(skill), skill.name)
    const ready = (scope?: object) => !!scope && !!ctx.tools.get('skill', scope)
      && tools.every(tool => !!ctx.tools.get(tool.name, scope))
    ctx.effect(() => ctx.systemPrompt.section({
      name: 'hippocampus:instructions', order: 620, interpolate: false,
      text: ({ scope }) => ready(scope) ? prompt : '',
    }), 'Hippocampus prompt')
    ctx.effect(() => ctx.systemPrompt.context({
      name: 'hippocampus:memory', order: 620, interpolate: false,
      text: ({ scope, signal }) => {
        if (!ready(scope)) return ''
        try { return memoryContext(store, signal) }
        catch (error) {
          if (signal?.aborted) return ''
          host.logger.warn(`Hippocampus could not assemble memory context: ${String(error)}`)
          return '记忆目录暂时无法读取。需要时可调用 `hippocampus_catalog` 核对。'
        }
      },
    }), 'Hippocampus memory context')
  }

  function mountAgent(agent: Agent) {
    if (host.agentPresets.composedPreset(agent.ctx) !== 'standard') return
    const scope = api.scopeOf(agent.ctx)
    const key = scope && api.scopeParentOf(scope)
    if (key) mount(key)
    return key
  }

  async function activePreset() {
    try { return await host.agentPresets.acquireScope('standard') }
    catch (error) {
      const code = (error as { code?: string })?.code
      if (code !== 'agent-preset/not-found' && code !== 'agent-preset/invalid') throw error
    }
  }

  function refresh() {
    if (stopped) return
    dirty = true
    pending ??= Promise.resolve().then(async () => {
      while (dirty && !stopped) {
        dirty = false
        await using preset = await activePreset()
        if (stopped) return
        if (preset) mount(preset.key)
        const active = new Set(host.agents.list().map(mountAgent))
        active.add(preset?.key)
        for (const [key, scope] of mounts) {
          if (active.has(key)) continue
          mounts.delete(key)
          await scope.dispose()
        }
      }
    }).catch(error => host.logger.warn(`Hippocampus could not register Standard capabilities: ${String(error)}`))
      .finally(() => { pending = undefined })
  }

  const listeners = [
    host.on('agent/created', ({ agent }) => { mountAgent(agent) }),
    host.on('agent/disposed', refresh),
    host.on('agent-preset/selected', refresh),
    host.on('tools/change', refresh),
  ]
  refresh()
  return async () => {
    stopped = true
    await Promise.all(listeners.map(off => off()))
    await pending
    await Promise.all([...mounts.values()].map(scope => scope.dispose()))
    mounts.clear()
  }
}
