import type { MemoryStore } from './store.ts'

const catalogBytes = 6 * 1024

export function memoryContext(store: MemoryStore, signal?: AbortSignal): string {
  const sections: string[] = []
  const profile = store.startupProfile()
  if (profile) sections.push(`## 用户画像\n\n${profile}`)
  else if (store.hasProfile()) sections.push('已有用户画像。需要时调用 `hippocampus_read`，传入 `{ "profile": true }`。')

  const lines: string[] = []
  let bytes = 0
  for (const entry of store.catalog(signal)) {
    const line = `- ${JSON.stringify(entry)}`
    bytes += Buffer.byteLength(line) + 1
    if (bytes > catalogBytes) {
      sections.push('## 记忆目录\n\n目录较长。需要时用 `hippocampus_catalog` 查找相关条目。')
      return sections.join('\n\n')
    }
    lines.push(line)
  }
  if (lines.length) sections.push(`## 记忆目录\n\n用 \`hippocampus_read\` 按 ID 读取相关正文。\n\n${lines.join('\n')}`)
  return sections.join('\n\n')
}
