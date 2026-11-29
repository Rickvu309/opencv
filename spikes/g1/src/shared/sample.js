export const SCRIPT_IDS = { A: 'scr-a', B: 'scr-b', C: 'scr-c', D: 'scr-d' }
export const SCRIPT_BASE = 'Nguyễn Văn Tuấn, Đại học Bách khoa, thực tập sinh'
export const DEMO_RUN = 'run_demo'
export const DEMO_BLOCK = 'bul-tiktok'
export const DEMO_TEXT = 'Wrote weekly TikTok scripts; three passed 100k views.'

const t = (text) => (text ? [{ type: 'text', text }] : [])
const p = (id, text) => ({ type: 'paragraph', attrs: { id }, content: t(text) })
const item = (genId, text, id = genId(), pid = genId(), checked = null) => ({
  type: 'listItem',
  attrs: { id, checked },
  content: [p(pid, text)],
})
const list = (genId, style, items, id = genId()) => ({ type: 'list', attrs: { id, style }, content: items })
const entry = (genId, title, date, blocks) => ({
  type: 'entry',
  attrs: { id: genId() },
  content: [
    { type: 'entryTitle', attrs: { id: genId() }, content: t(title) },
    { type: 'entryDate', attrs: { id: genId() }, content: t(date) },
    ...blocks,
  ],
})
const section = (genId, kind, title, content) => ({
  type: 'section',
  attrs: { id: genId(), kind },
  content: [{ type: 'sectionTitle', attrs: { id: genId() }, content: t(title) }, ...content],
})

export function sampleDocJson(genId, { fill = 1 } = {}) {
  const experience = []
  for (let i = 0; i < fill; i++) {
    experience.push(
      entry(genId, 'Marketing Intern, Lumière', 'Jun 2025 to now', [
        list(genId, 'bullet', [
          item(genId, 'Ran 12 social campaigns and grew followers by 38% in four months.'),
          item(genId, DEMO_TEXT, i === 0 ? 'li-tiktok' : genId(), i === 0 ? DEMO_BLOCK : genId()),
          item(genId, 'Built a content calendar with Canva and Google Sheets for three brands.'),
        ]),
      ]),
      entry(genId, 'Content Assistant, Hoa Sen Cosmetics', '2024 to 2025', [
        p(genId(), 'Wrote product descriptions and replied to customer comments in Vietnamese and English.'),
        list(genId, 'bullet', [
          item(genId, 'Raised repeat orders from fans of the Facebook page by 12%.'),
          item(genId, 'Photographed 40 products for the shop and tagged each with keywords.'),
        ]),
      ]),
    )
  }
  const doc = {
    type: 'doc',
    content: [
      {
        type: 'header',
        content: [
          { type: 'name', attrs: { id: genId() }, content: t('Nguyễn Thị Thuỳ Linh') },
          { type: 'contact', attrs: { id: genId() }, content: t('linh.nguyen@gmail.com  |  090 123 4567  |  Ho Chi Minh City') },
        ],
      },
      section(genId, 'experience', 'Experience', experience),
      section(genId, 'education', 'Education', [
        entry(genId, 'Đại học Kinh tế TP.HCM', '2022 to 2026', [p(genId(), 'Quản trị kinh doanh, GPA 3.4 out of 4.0.')]),
      ]),
      section(genId, 'skills', 'Skills', [p(genId(), 'Canva, Figma, CapCut, Google Analytics, Facebook Ads.')]),
      section(genId, 'projects', 'Projects', [
        list(genId, 'numbered', [item(genId, 'Launch video for a skincare brand'), item(genId, 'Student club fundraising page')]),
      ]),
      section(genId, 'activities', 'Activities', [
        list(genId, 'check', [item(genId, 'Club media lead', genId(), genId(), true), item(genId, 'Volunteer, Spring Festival', genId(), genId(), false)]),
      ]),
      section(genId, 'custom', 'IME scripts', [
        p(SCRIPT_IDS.A, ''),
        p(SCRIPT_IDS.B, SCRIPT_BASE),
        p(SCRIPT_IDS.C, ''),
        p(SCRIPT_IDS.D, SCRIPT_BASE),
      ]),
    ],
  }
  return doc
}
