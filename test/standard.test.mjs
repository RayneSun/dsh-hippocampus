import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'

const { DSH_TEST_CLI, DSH_TEST_ARCHIVE } = process.env

test('registers and executes Hippocampus in an isolated DSH Standard profile', {
  skip: !DSH_TEST_CLI || !DSH_TEST_ARCHIVE ? 'Set DSH_TEST_CLI and DSH_TEST_ARCHIVE to run the native integration.' : false,
  timeout: 60_000,
}, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'hippocampus-dsh-'))
  const home = join(directory, 'home')
  const env = { ...process.env, DSH_HOME: home, DSH_AGENTS_HOME: join(home, 'agents') }
  let child
  let exited
  let log = ''
  try {
    const cli = resolve(DSH_TEST_CLI)
    const archive = resolve(DSH_TEST_ARCHIVE)
    execFileSync(process.execPath, [cli, 'plugin', '--profile', 'web', 'add', archive, '--ignore-scripts'], {
      env, encoding: 'utf8', timeout: 30_000,
    })
    const fixture = join(directory, 'standard.mjs')
    await copyFile(new URL('./fixtures/standard.mjs', import.meta.url), fixture)
    const patch = join(directory, 'fixture.yml')
    await writeFile(patch, `- insert:\n    - id: hippocampus-fixture\n      name: ${JSON.stringify(pathToFileURL(fixture).href)}\n`)
    child = spawn(process.execPath, [cli, '--profile', 'web', '--patch', patch, '--host', '127.0.0.1', '--port', '0', '--no-open'], { env })
    exited = new Promise(resolve => child.once('close', resolve))
    child.stdout.on('data', data => { log += data })
    child.stderr.on('data', data => { log += data })
    let result
    const report = join(home, 'profiles', 'web', 'hippocampus-result.json')
    for (let attempt = 0; attempt < 200 && child.exitCode === null; attempt++) {
      try { result = JSON.parse(await readFile(report, 'utf8')); break }
      catch (error) { if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error }
      await wait(100)
    }
    assert.ok(result?.ok, result?.error ?? log)
  } finally {
    child?.kill('SIGTERM')
    if (exited && !await Promise.race([exited.then(() => true), wait(1500, false, { ref: false })])) {
      child.kill('SIGKILL')
      await exited
    }
    await rm(directory, { recursive: true, force: true })
  }
})
