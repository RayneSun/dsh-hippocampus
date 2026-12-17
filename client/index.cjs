window.__ModuleLoader__.load({
  id: '@cmjt/dsh-hippocampus',
  factory(require) {
    const { createElement } = require('react')
    const { DisclosureRow, IconSearchOutlineRegular } = require('@deepseek-ai/dsh-client-ui-primitives')
    const icon = createElement(IconSearchOutlineRegular, { size: 14 })
    const slot = 'tool.call.toolview'

    function MemoryRow({ phase, block, useDisclosure, inspect }) {
      const { expanded, toggle } = useDisclosure()
      const done = phase === 'result'
      const text = done ? block.content.filter(part => part.type === 'text').map(part => part.text).join('\n') : ''
      const failure = block.error?.code === 'interrupted' ? '已停止' : '读取失败'
      const status = done && block.isError ? failure : undefined
      return createElement(DisclosureRow, {
        title: '忆往昔', icon, open: expanded, expandable: !!text, onToggle: toggle, running: !done,
        expandOnRowClick: true, collapsedContent: status,
        headerAccessory: expanded && inspect ? createElement('button', { type: 'button', onClick: inspect }, '查看调用') : undefined,
      }, expanded && text ? createElement('pre', { style: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } }, text) : undefined)
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject(slot, function* () {
          for (const key of ['hippocampus_catalog', 'hippocampus_read']) {
            yield ctx.slots.register({ name: slot, key }, MemoryRow)
          }
        })
      },
    }
  },
})
