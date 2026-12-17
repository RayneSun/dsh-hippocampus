import { closeSync, constants, fstatSync, openSync, readdirSync, readSync, realpathSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { parseEntry, type EntryMetadata } from './frontmatter.ts'

const headerBytes = 4 * 1024
export const profileBytes = 2 * 1024
const documentBytes = 64 * 1024
const startupMarkers = new Set(['<!-- dsh-hippocampus:startup-context -->', '<!-- dsh-ciri:startup-context -->'])

export type MemoryEntry = EntryMetadata & { id: string }

function ifPresent<T>(read: () => T): T | undefined {
  try { return read() }
  catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code !== 'ENOENT' && code !== 'ENOTDIR' && code !== 'ELOOP') throw error
  }
}

function validSegment(segment: string): boolean {
  return !!segment && !segment.startsWith('.') && !/[\\:\u0000-\u001f\u007f]|[. ]$/u.test(segment)
}

function memoryDirectory(segment: string): boolean {
  return validSegment(segment) && segment.toLowerCase() !== 'references'
}

function canonicalChild(path: string): boolean {
  return ifPresent(() => realpathSync.native(path)) === path
}

function readText(path: string, buffer: Buffer, truncate = false): string | undefined {
  if (!canonicalChild(path)) return
  return ifPresent(() => {
    const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    try {
      const file = fstatSync(fd)
      if (!file.isFile() || !canonicalChild(path)) return
      const current = statSync(path)
      if (file.dev !== current.dev || file.ino !== current.ino) return
      if (!truncate && file.size >= buffer.length) throw new Error('Markdown 超出读取上限，请通过宿主文件工具按需查看。')
      let length = 0
      while (length < buffer.length) {
        const read = readSync(fd, buffer, length, buffer.length - length, length)
        if (!read) break
        length += read
      }
      if (!truncate && length === buffer.length) throw new Error('Markdown 超出读取上限，请通过宿主文件工具按需查看。')
      return buffer.toString('utf8', 0, length)
    } finally { closeSync(fd) }
  })
}

function idSegments(id: string): string[] {
  const segments = id.split('/')
  if (!validSegment(segments.at(-1) ?? '') || !segments.slice(0, -1).every(memoryDirectory)) {
    throw new Error('无效的记忆 ID，请使用目录列出的条目 ID。')
  }
  return segments
}

function referenceSegments(reference: string): string[] {
  const segments = reference.split('/')
  if (!segments.every(validSegment) || !/\.(?:md|txt)$/u.test(segments.at(-1) ?? '')) {
    throw new Error('引用路径应指向该条目 references/ 下的 Markdown 或文本文件。')
  }
  return segments
}

export class MemoryStore {
  readonly root: string

  constructor(root: string) {
    this.root = root
  }

  private physicalRoot() {
    return ifPresent(() => realpathSync.native(this.root))
  }

  *catalog(signal?: AbortSignal): Generator<MemoryEntry> {
    const root = this.physicalRoot()
    if (!root) return
    const buffer = Buffer.alloc(headerBytes)

    function* walk(directory: string, prefix: string): Generator<MemoryEntry> {
      if (!canonicalChild(directory)) return
      const items = ifPresent(() => readdirSync(directory, { withFileTypes: true })) ?? []
      for (const item of items.sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
        signal?.throwIfAborted()
        const path = join(directory, item.name)
        if (item.isDirectory() && memoryDirectory(item.name)) yield* walk(path, `${prefix}${item.name}/`)
        if (!item.isFile() || !item.name.endsWith('.md')) continue
        const name = item.name.slice(0, -3)
        if (!validSegment(name)) continue
        const entry = parseEntry(readText(path, buffer, true) ?? '')
        if (entry) yield { id: `${prefix}${name}`, ...entry.metadata }
      }
    }

    yield* walk(join(root, 'memory'), '')
  }

  hasProfile(): boolean {
    const root = this.physicalRoot()
    if (!root) return false
    const path = join(root, 'profile.md')
    return canonicalChild(path) && !!ifPresent(() => statSync(path).isFile())
  }

  startupProfile(): string | undefined {
    const root = this.physicalRoot()
    if (!root) return
    const text = readText(join(root, 'profile.md'), Buffer.alloc(profileBytes + 1), true)
    if (!text || Buffer.byteLength(text) > profileBytes) return
    const lines = text.split(/\r?\n/u)
    if (!startupMarkers.has(lines[2]?.trim() ?? '')) return
    return [...lines.slice(0, 2), ...lines.slice(3)].join('\n').trim()
  }

  readProfile() {
    const root = this.physicalRoot()
    if (!root) return
    const path = join(root, 'profile.md')
    const text = readText(path, Buffer.alloc(documentBytes + 1))
    if (text !== undefined) return { path, text: text.trim() }
  }

  readEntry(id: string, reference?: string) {
    const segments = idSegments(id)
    const referenceParts = reference === undefined ? undefined : referenceSegments(reference)
    const root = this.physicalRoot()
    if (!root) return
    const base = join(root, 'memory', ...segments)
    const path = `${base}.md`
    const buffer = Buffer.alloc(documentBytes + 1)
    const header = parseEntry(readText(path, buffer.subarray(0, headerBytes), true) ?? '')
    if (!header) return
    if (referenceParts) {
      const referencePath = join(base, 'references', ...referenceParts)
      const text = readText(referencePath, buffer)
      if (text !== undefined) return { path: referencePath, text: text.trim() }
      return
    }
    const entry = parseEntry(readText(path, buffer) ?? '')
    if (entry) return { path, text: entry.body }
  }
}
