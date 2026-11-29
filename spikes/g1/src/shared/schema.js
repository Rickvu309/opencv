import { Node, Mark, getSchema } from '@tiptap/core'
import Bold from '@tiptap/extension-bold'
import Italic from '@tiptap/extension-italic'
import Underline from '@tiptap/extension-underline'
import {
  insertion as libInsertion,
  deletion as libDeletion,
  modification as libModification,
} from '@handlewithcare/prosemirror-suggest-changes'

export const TEXT_BLOCK_TYPES = ['name', 'contact', 'sectionTitle', 'entryTitle', 'entryDate', 'paragraph']
export const CONTAINER_TYPES = ['section', 'entry', 'list', 'listItem']
export const ID_TYPES = [...TEXT_BLOCK_TYPES, ...CONTAINER_TYPES]

const idAttr = {
  id: {
    default: null,
    keepOnSplit: false,
    parseHTML: (el) => el.getAttribute('data-id'),
    renderHTML: (a) => (a.id ? { 'data-id': a.id } : {}),
  },
}

const suggestAttr = {
  suggest: {
    default: null,
    keepOnSplit: false,
    parseHTML: () => null,
    renderHTML: (a) =>
      a.suggest ? { 'data-suggest': a.suggest.kind, 'data-change-id': a.suggest.changeId } : {},
  },
}

const textBlock = (name, tag, extra = {}) =>
  Node.create({
    name,
    group: extra.group,
    content: 'inline*',
    marks: extra.marks,
    defining: true,
    addAttributes: () => ({ ...idAttr, ...(extra.attrs ?? {}) }),
    parseHTML: () => [{ tag: `${tag}[data-node="${name}"]` }],
    renderHTML: ({ HTMLAttributes }) => [tag, { ...HTMLAttributes, 'data-node': name }, 0],
  })

const Doc = Node.create({ name: 'doc', topNode: true, content: 'header section*' })
const Text = Node.create({ name: 'text', group: 'inline' })

const Header = Node.create({
  name: 'header',
  content: 'name contact',
  defining: true,
  parseHTML: () => [{ tag: 'header' }],
  renderHTML: ({ HTMLAttributes }) => ['header', HTMLAttributes, 0],
})

const SUGGEST_ONLY = 'insertion deletion modification'
const NameNode = textBlock('name', 'h1', { marks: SUGGEST_ONLY })
const Contact = textBlock('contact', 'p')

const Section = Node.create({
  name: 'section',
  content: 'sectionTitle (entry | block)*',
  defining: true,
  addAttributes: () => ({
    ...idAttr,
    ...suggestAttr,
    kind: {
      default: 'custom',
      parseHTML: (el) => el.getAttribute('data-kind') ?? 'custom',
      renderHTML: (a) => ({ 'data-kind': a.kind }),
    },
  }),
  parseHTML: () => [{ tag: 'section' }],
  renderHTML: ({ HTMLAttributes }) => ['section', HTMLAttributes, 0],
})

const SectionTitle = textBlock('sectionTitle', 'h2', { marks: SUGGEST_ONLY })

const Entry = Node.create({
  name: 'entry',
  content: 'entryTitle entryDate block*',
  defining: true,
  addAttributes: () => ({ ...idAttr, ...suggestAttr }),
  parseHTML: () => [{ tag: 'div[data-node="entry"]' }],
  renderHTML: ({ HTMLAttributes }) => ['div', { ...HTMLAttributes, 'data-node': 'entry' }, 0],
})

const EntryTitle = textBlock('entryTitle', 'h3')
const EntryDate = textBlock('entryDate', 'p', { marks: SUGGEST_ONLY })

const Paragraph = textBlock('paragraph', 'p', {
  group: 'block',
  attrs: {
    ...suggestAttr,
    style: {
      default: 'normal',
      parseHTML: (el) => el.getAttribute('data-style') ?? 'normal',
      renderHTML: (a) => ({ 'data-style': a.style }),
    },
    align: {
      default: 'left',
      parseHTML: (el) => el.getAttribute('data-align') ?? 'left',
      renderHTML: (a) => ({ 'data-align': a.align }),
    },
  },
})

const List = Node.create({
  name: 'list',
  group: 'block',
  content: 'listItem+',
  defining: true,
  addAttributes: () => ({
    ...idAttr,
    ...suggestAttr,
    style: {
      default: 'bullet',
      parseHTML: (el) => el.getAttribute('data-style') ?? 'bullet',
      renderHTML: (a) => ({ 'data-style': a.style }),
    },
  }),
  parseHTML: () => [{ tag: 'ul[data-node="list"]' }],
  renderHTML: ({ HTMLAttributes }) => ['ul', { ...HTMLAttributes, 'data-node': 'list' }, 0],
})

const ListItem = Node.create({
  name: 'listItem',
  content: 'paragraph',
  defining: true,
  addAttributes: () => ({
    ...idAttr,
    ...suggestAttr,
    checked: {
      default: null,
      parseHTML: (el) => (el.hasAttribute('data-checked') ? el.getAttribute('data-checked') === 'true' : null),
      renderHTML: (a) => (a.checked === null ? {} : { 'data-checked': String(a.checked) }),
    },
  }),
  parseHTML: () => [{ tag: 'li' }],
  renderHTML: ({ HTMLAttributes }) => ['li', HTMLAttributes, 0],
})

const libAttrs = (spec, extra = {}) => () =>
  Object.fromEntries(
    Object.entries({ ...spec.attrs, ...extra }).map(([k, v]) => [
      k,
      { default: v && 'default' in v ? v.default : null, rendered: false },
    ]),
  )

const suggestionMark = (name, spec, tag) =>
  Mark.create({
    name,
    inclusive: false,
    excludes: spec.excludes,
    keepOnSplit: false,
    addAttributes: libAttrs(spec, { runId: { default: null } }),
    parseHTML: () => [],
    renderHTML: ({ mark }) => [tag, { 'data-change-id': mark.attrs.id, 'data-run-id': mark.attrs.runId ?? '' }, 0],
  })

const Insertion = suggestionMark('insertion', libInsertion, 'ins')
const Deletion = suggestionMark('deletion', libDeletion, 'del')
const Modification = Mark.create({
  name: 'modification',
  inclusive: false,
  excludes: libModification.excludes,
  addAttributes: libAttrs(libModification, { runId: { default: null } }),
  parseHTML: () => [],
  renderHTML: ({ mark }) => ['span', { 'data-modification': mark.attrs.id }, 0],
})

export const schemaExtensions = [
  Doc, Text, Header, NameNode, Contact, Section, SectionTitle, Entry, EntryTitle, EntryDate,
  Paragraph, List, ListItem, Bold, Italic, Underline, Insertion, Deletion, Modification,
]

export const schema = getSchema(schemaExtensions)
