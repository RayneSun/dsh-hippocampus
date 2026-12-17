import type { MemoryEntry, MemoryStore } from './store.ts'

function argumentsOf(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('参数须为对象。')
  return value as Record<string, unknown>
}

const output = {
  schema: { type: 'object', additionalProperties: true },
  render: (_args: unknown, value: unknown) => [{ type: 'text', text: JSON.stringify(value) }],
}

const presentation = {
  host: 'independent' as const,
  presentCall: () => ({ card: 'generic' as const, title: '忆往昔', kind: 'read' as const }),
}

export function createMemoryTools(store: MemoryStore) {
  return [
    {
      ...presentation,
      name: 'hippocampus_catalog',
      description: '列出长期记忆的 ID、名称和用途。可在文件头元数据中按关键词查找。结果提供记忆根目录和画像是否存在。',
      parameters: {
        type: 'object', additionalProperties: false,
        properties: {
          query: { type: 'string', description: '匹配 ID、名称、描述和查阅条件。以空格分隔多个词。' },
          offset: { type: 'integer', minimum: 0, description: '上一页返回的 nextOffset。' },
          limit: { type: 'integer', minimum: 1, maximum: 25, description: '每页条数，默认 10。' },
        },
      },
      output,
      async execute(input: unknown, { signal }: { signal: AbortSignal }) {
        const { query = '', offset = 0, limit = 10 } = argumentsOf(input)
        if (typeof query !== 'string' || typeof offset !== 'number' || !Number.isSafeInteger(offset) || offset < 0
          || typeof limit !== 'number' || !Number.isSafeInteger(limit) || limit < 1 || limit > 25) {
          throw new Error('查询应为文本，offset 须为非负整数，limit 须在 1 到 25 之间。')
        }
        signal.throwIfAborted()
        const terms = query.toLowerCase().trim().split(/\s+/u).filter(Boolean)
        const entries: MemoryEntry[] = []
        let skipped = 0
        let nextOffset: number | null = null
        for (const entry of store.catalog(signal)) {
          const metadata = Object.values(entry).join('\n').toLowerCase()
          if (!terms.every(term => metadata.includes(term))) continue
          if (skipped < offset) { skipped++; continue }
          if (entries.length === limit) { nextOffset = offset + entries.length; break }
          entries.push(entry)
        }
        return { root: store.root, hasProfile: store.hasProfile(), entries, nextOffset }
      },
    },
    {
      ...presentation,
      name: 'hippocampus_read',
      description: '按 ID 读取记忆正文。读正文里的引用时一并传入 reference，读用户画像时单独传入 profile: true。',
      parameters: {
        type: 'object', additionalProperties: false,
        properties: {
          id: { type: 'string', description: '记忆目录列出的条目 ID。' },
          reference: { type: 'string', description: '引用路径，相对于该条目自身的 references/。' },
          profile: { type: 'boolean', description: '为 true 时读取根目录的用户画像。' },
        },
      },
      output,
      async execute(input: unknown, { signal }: { signal: AbortSignal }) {
        const { id, reference, profile } = argumentsOf(input)
        signal.throwIfAborted()
        if (profile === true && id === undefined && reference === undefined) {
          const result = store.readProfile()
          if (!result) throw new Error('用户画像尚不存在或无法读取。')
          return result
        }
        if (typeof id !== 'string' || (reference !== undefined && typeof reference !== 'string') || profile !== undefined) {
          throw new Error('请传入 id 和可选的 reference，或单独传入 profile: true。')
        }
        const result = store.readEntry(id, reference)
        if (!result) throw new Error('记忆条目或引用不存在，请核对当前目录和正文链接。')
        return result
      },
    },
  ]
}
