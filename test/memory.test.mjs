import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { memoryContext } from '../src/context.ts'
import { MemoryStore } from '../src/store.ts'
import { createMemoryTools } from '../src/tools.ts'

function fixture(t) {
  const location = mkdtempSync(join(tmpdir(), 'hippocampus-'))
  t.after(() => rmSync(location, { recursive: true, force: true }))
  const root = join(location, 'brain')
  function write(relative, text) {
    const path = join(root, relative)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, text)
  }
  return { root, store: new MemoryStore(root), write, location }
}

function entry(name, text = 'private body', description = '查询长期资料') {
  return `---\nname: ${name}\ndescription: ${description}\nwhenToUse: 核对资料时\n---\n\n${text}\n`
}

test('starts empty, reads marked short profiles and keeps old or large profiles on demand', t => {
  const { store, write } = fixture(t)
  assert.equal(memoryContext(store), '')
  assert.equal(store.hasProfile(), false)

  write('profile.md', '# 用户画像\n\n详细旧画像')
  assert.match(memoryContext(store), /hippocampus_read/)
  assert.doesNotMatch(memoryContext(store), /详细旧画像/)
  assert.match(store.readProfile().text, /详细旧画像/)

  for (const marker of ['dsh-hippocampus', 'dsh-ciri']) {
    write('profile.md', `# 用户画像\n\n<!-- ${marker}:startup-context -->\n\n- 使用中文`)
    assert.match(memoryContext(store), /使用中文/)
    assert.doesNotMatch(memoryContext(store), /startup-context/)
  }
  write('profile.md', '# 用户画像\n\n<!-- dsh-hippocampus:startup-context -->\n\n' + '长'.repeat(1200))
  assert.doesNotMatch(memoryContext(store), /长长长/)
  assert.match(store.readProfile().text, /长长长/)
})

test('exposes nested entry metadata and reads bodies and references independently', t => {
  const { store, write } = fixture(t)
  write('memory/areas/work.md', entry('工作', '正文见 [资料](work/references/example.md)'))
  write('memory/areas/work/references/example.md', entry('仅按需引用'))
  write('memory/areas/work/references/notes.txt', '引用文本')
  write('memory/prefs.md', '\uFEFF' + entry('"偏好"').replaceAll('\n', '\r\n'))
  write('memory/invalid.md', '# 无元数据')
  write('memory/.ignored/entry.md', entry('隐藏'))
  assert.deepEqual([...store.catalog()].map(({ id, name }) => ({ id, name })), [
    { id: 'areas/work', name: '工作' }, { id: 'prefs', name: '偏好' },
  ])
  const context = memoryContext(store)
  assert.match(context, /核对资料时/)
  assert.doesNotMatch(context, /private body|正文见|仅按需引用|隐藏/)
  assert.match(store.readEntry('areas/work').text, /正文见/)
  assert.equal(store.readEntry('areas/work', 'notes.txt').text, '引用文本')

  write('memory/prefs.md', entry('新偏好', 'updated'))
  assert.match(memoryContext(store), /新偏好/)
  assert.equal(store.readEntry('prefs').text, 'updated')
})

test('bounds disclosure and prevents traversal and following linked descendants', t => {
  const { store, write, root, location } = fixture(t)
  for (let i = 0; i < 15; i++) write(`memory/item-${i}.md`, entry(`条目${i}`, 'private body', '用途'.repeat(150)))
  assert.match(memoryContext(store), /目录较长/)
  assert.doesNotMatch(memoryContext(store), /private body|item-0/)
  write('memory/large.md', entry('长正文', '长'.repeat(24000)))
  assert.ok([...store.catalog()].find(e => e.id === 'large'))
  assert.throws(() => store.readEntry('large'), /读取上限/)
  write('memory/reference.md', entry('引用'))
  write('memory/reference/references/ok.md', '公开文本')
  writeFileSync(join(location, 'external.md'), entry('外部来源'))
  symlinkSync(join(location, 'external.md'), join(root, 'memory', 'escaped.md'))
  symlinkSync(location, join(root, 'memory', 'escaped-dir'))
  symlinkSync(join(location, 'external.md'), join(root, 'memory/reference/references/escaped.md'))
  for (const id of ['../profile', '/profile', 'reference/references/ok', 'x\\y']) {
    assert.throws(() => store.readEntry(id), /记忆 ID/)
  }
  assert.throws(() => store.readEntry('reference', '../reference.md'), /引用路径/)
  assert.equal(store.readEntry('reference', 'escaped.md'), undefined)
  assert.equal(store.readEntry('escaped'), undefined)
  assert.equal(store.readEntry('escaped-dir/external'), undefined)
  assert.ok([...store.catalog()].every(e => !e.id.includes('escaped')))
})

test('catalog tool matches metadata, pages results and respects cancellation', async t => {
  const { root, store, write } = fixture(t)
  const [catalog, read] = createMemoryTools(store)
  const execution = { signal: new AbortController().signal }
  assert.deepEqual(await catalog.execute({}, execution), { root, hasProfile: false, entries: [], nextOffset: null })
  write('memory/a.md', entry('报销', '正文里的独有字段', '差旅款项步骤'))
  write('memory/b.md', entry('差旅发票', '另一条正文', '查找报销凭证'))
  const first = await catalog.execute({ query: '差旅 报销', limit: 1 }, execution)
  assert.equal(first.entries[0].id, 'a')
  assert.equal(first.nextOffset, 1)
  const second = await catalog.execute({ query: '差旅 报销', offset: first.nextOffset, limit: 1 }, execution)
  assert.equal(second.entries[0].id, 'b')
  assert.equal(second.nextOffset, null)
  assert.deepEqual((await catalog.execute({ query: '独有字段' }, execution)).entries, [])
  assert.equal((await read.execute({ id: 'a' }, execution)).text, '正文里的独有字段')
  await assert.rejects(read.execute({ profile: true, id: 'a' }, execution), /单独传入/)
  await assert.rejects(catalog.execute({}, { signal: AbortSignal.abort() }), { name: 'AbortError' })
})
