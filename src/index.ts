import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'
import { registerStandard, type StandardHost } from './standard.ts'
import { MemoryStore } from './store.ts'

export const name = 'dsh-hippocampus'
export const inject = ['profileContext', 'agentPresets', 'agents', 'tools', 'skills', 'systemPrompt']

function memoryRoot(profile: string, brainDir?: string) {
  const configured = brainDir?.trim()
  if (!configured) return join(profile, 'data', 'dsh-hippocampus')
  if (configured.startsWith('~/')) return resolve(homedir(), configured.slice(2))
  if (!isAbsolute(configured)) throw new Error('brainDir 须为绝对路径或以 ~/ 开头。')
  return resolve(configured)
}

export function apply(ctx: StandardHost, config: { brainDir?: string } = {}) {
  const store = new MemoryStore(memoryRoot(ctx.profileContext.dir, config.brainDir))
  const prompt = readFileSync(new URL('../prompts/memory.md', import.meta.url), 'utf8').trim()
  const content = readFileSync(new URL('../skills/hippocampus-memory/SKILL.md', import.meta.url), 'utf8').trim()
  ctx.effect(() => registerStandard(ctx, store, prompt, {
    name: 'hippocampus-memory', description: '按需使用、组织和更新长期 Markdown 记忆。', content,
    source: 'runtime', invocation: { userInvocable: true, modelInvocable: true },
  }), 'Hippocampus Standard capabilities')
}
