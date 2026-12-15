import { Extension } from '@tiptap/core'
import type { Node } from '@tiptap/pm/model'
import { Plugin } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

function decorateLongRuns(doc: Node) {
  const decorations: Decoration[] = []
  doc.descendants((node, position) => {
    if (!node.isTextblock) return

    // Break only unusually long runs. Spaces and inline atoms keep normal wrapping.
    let text = ''
    let start = 0
    const decorate = () => {
      for (const match of text.matchAll(/[^\s\u200B]{40,}/gu)) {
        const from = position + 1 + start + match.index
        decorations.push(Decoration.inline(from, from + match[0].length, { class: 'record-long-run' }))
      }
      text = ''
    }

    node.forEach((child, offset) => {
      if (!child.isText) {
        decorate()
        return
      }
      if (!text) start = offset
      text += child.text
    })
    decorate()
    return false
  })
  return DecorationSet.create(doc, decorations)
}

export const NoteLongRuns = Extension.create({
  name: 'noteLongRuns',
  addProseMirrorPlugins() {
    return [new Plugin<DecorationSet>({
      state: {
        init: (_, state) => decorateLongRuns(state.doc),
        apply: (transaction, previous) => transaction.docChanged ? decorateLongRuns(transaction.doc) : previous,
      },
      props: {
        decorations(state) {
          return this.getState(state)
        },
      },
    })]
  },
})
