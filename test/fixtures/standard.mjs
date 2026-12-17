import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'

export const inject = ['agents', 'agentPresets', 'profileContext', 'systemPrompt', 'tools', 'skills']

export function apply(ctx) {
  const profile = ctx.profileContext.dir
  const report = join(profile, 'hippocampus-result.json')

  void verify().then(
    () => writeFile(report, JSON.stringify({ ok: true })),
    error => writeFile(report, JSON.stringify({ error: String(error.stack ?? error) })),
  )

  async function verify() {
    assert.equal(ctx.agents.list().length, 0)
    const names = ['hippocampus_catalog', 'hippocampus_read']
    let standard
    for (let attempt = 0; attempt < 50 && !standard; attempt++) {
      try { standard = await ctx.agentPresets.acquireScope('standard') }
      catch (error) {
        if (error.code !== 'agent-preset/not-found') throw error
        await wait(30)
      }
    }
    assert.ok(standard, 'Standard preset did not start')
    await using preset = standard
    for (let attempt = 0; attempt < 50 && !ctx.tools.get(names[0], preset.key); attempt++) await wait(30)
    for (const name of names) {
      const tool = ctx.tools.get(name, preset.key)
      assert.equal(typeof tool?.execute, 'function', name)
      assert.equal(tool.presentCall({}).title, '忆往昔')
      assert.equal(ctx.tools.get(name), undefined)
    }
    const skill = await ctx.skills.get('hippocampus-memory', { scope: preset.key })
    assert.match(skill?.content ?? '', /hippocampus_read/)

    const cwd = join(profile, 'workspace')
    await mkdir(cwd, { recursive: true })
    const { agent } = await ctx.agents.create({
      sessionId: randomUUID(), meta: { cwd, agentPreset: 'standard' },
      async setup(scope) { await ctx.agentPresets.mount(scope, 'standard') },
    })
    const call = async (name, args) => {
      const { results: [{ result }] } = await ctx.tools.execute({
        agent, calls: [{ type: 'tool-call', id: randomUUID(), name, arguments: JSON.stringify(args) }],
        signal: AbortSignal.timeout(5000),
      })
      assert.equal(result.isError, false, JSON.stringify(result.content))
      return result
    }
    const context = () => ctx.systemPrompt.assemble({ scope: agent, agent })
    const initial = await context()
    assert.match(initial.sections.find(section => section.name === 'hippocampus:instructions')?.text ?? '', /hippocampus-memory/)
    assert.equal(initial.contexts.find(section => section.name === 'hippocampus:memory')?.text ?? '', '')
    const loaded = await call('skill', { name: 'hippocampus-memory' })
    assert.match(loaded.value.content, /hippocampus_catalog/)
    const { value: empty } = await call('hippocampus_catalog', {})
    assert.deepEqual(empty.entries, [])
    const base = join(profile, 'data', 'dsh-hippocampus')
    assert.equal(empty.root, base)
    await mkdir(join(base, 'memory'), { recursive: true })
    await writeFile(join(base, 'profile.md'), '# 用户画像\n\n<!-- dsh-hippocampus:startup-context -->\n\nPROFILE FIXTURE')
    await writeFile(join(base, 'memory', 'lookup.md'), '---\nname: CATALOG FIXTURE\ndescription: 可检索的条目\n---\n\nBODY FIXTURE')
    const snapshot = (await context()).contexts.find(section => section.name === 'hippocampus:memory')?.text ?? ''
    assert.match(snapshot, /PROFILE FIXTURE/)
    assert.match(snapshot, /CATALOG FIXTURE/)
    assert.doesNotMatch(snapshot, /BODY FIXTURE/)
    const { value: catalog } = await call('hippocampus_catalog', { query: 'catalog' })
    assert.deepEqual(catalog.entries.map(e => e.id), ['lookup'])
    const { value: body } = await call('hippocampus_read', { id: 'lookup' })
    assert.equal(body.text, 'BODY FIXTURE')
  }
}
