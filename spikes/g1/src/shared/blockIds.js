import { Plugin, PluginKey } from '@tiptap/pm/state'
import { ReplaceStep, ReplaceAroundStep } from '@tiptap/pm/transform'
import { ID_TYPES } from './schema.js'

export const blockIdsKey = new PluginKey('blockIds')

const sliceHasBlock = (slice) => {
  let hit = false
  slice.content.forEach((n) => {
    if (!n.isInline) hit = true
  })
  return hit
}

const structural = (trs) =>
  trs.some((tr) =>
    tr.steps.some(
      (s) => (s instanceof ReplaceStep || s instanceof ReplaceAroundStep) && s.slice && sliceHasBlock(s.slice),
    ),
  )

export function createBlockIdsPlugin({ genId }) {
  return new Plugin({
    key: blockIdsKey,
    appendTransaction(trs, _old, newState) {
      if (!trs.some((t) => t.docChanged)) return null
      const first = trs.find((t) => t.docChanged)
      const initial = first.getMeta(blockIdsKey)?.scan
      if (!initial && !structural(trs)) return null
      const groups = new Map()
      const missing = []
      newState.doc.descendants((node, pos) => {
        if (!ID_TYPES.includes(node.type.name)) return true
        const id = node.attrs.id
        if (!id) missing.push(pos)
        else {
          const list = groups.get(id) ?? []
          list.push({ pos, node })
          groups.set(id, list)
        }
        return true
      })
      const fix = [...missing]
      for (const list of groups.values()) {
        if (list.length < 2) continue
        const keeper = list.find((e) => e.node.textContent.length > 0) ?? list[0]
        for (const e of list) if (e !== keeper) fix.push(e.pos)
      }
      if (!fix.length) return null
      const tr = newState.tr
      for (const pos of fix) tr.setNodeAttribute(pos, 'id', genId())
      return tr.setMeta('addToHistory', false)
    },
  })
}
