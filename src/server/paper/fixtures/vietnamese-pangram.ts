import type { FontId } from "../../../domain/paper/templates.ts"
import { designOf } from "../print.ts"
import { type CorpusCv, corpusCv } from "./g1c-corpus.ts"

const VOWELS = ["a", "ă", "â", "e", "ê", "i", "o", "ô", "ơ", "u", "ư", "y"]
const TONES = ["", "̀", "́", "̉", "̃", "̣"]

/**
 * One bullet per vowel: its six tones in lower and upper case. Each opens with a narrow "t", the
 * hardest case for pdfminer to keep a bullet on its line.
 */
const toneRows = VOWELS.map((v) => {
  const lower = TONES.map((t) => `t${v}${t}`.normalize("NFC"))
  return [...lower, ...lower.map((s) => s.toLocaleUpperCase("vi"))].join(" ")
})

/** A CV that uses every precomposed Vietnamese letter, đ, bullets and links, in one Font menu face. */
export function vietnamesePangram(font: FontId): CorpusCv {
  const cv = corpusCv({
    id: `pangram-${font}`,
    class: "fit",
    doc: {
      design: {
        template: "classic",
        font: "inter",
        size: 10,
        density: "normal",
        margins: "normal",
      },
      header: {
        name: "Hoàng Thị Ngọc Trần",
        contact: [
          "Đà Nẵng · ",
          { text: "ngoc.tran@example.com", href: "mailto:ngoc.tran@example.com" },
          " · ",
          { text: "portfolio.example.com", href: "https://portfolio.example.com/" },
        ],
      },
      sections: [
        {
          kind: "experience",
          title: "Kinh nghiệm",
          children: [
            {
              type: "entry",
              title: "Trưởng nhóm Marketing, Công ty Ánh Dương",
              date: "2023 – 2025",
              blocks: [
                { type: "paragraph", inline: "Đọc hiểu tốt, trọng tâm rõ, chỉ tiêu đạt được." },
                {
                  type: "list",
                  items: [
                    "Trăm năm trong cõi người ta, chữ tài chữ mệnh khéo là ghét nhau.",
                    "Đường đi đến Đà Lạt.",
                  ],
                },
              ],
            },
          ],
        },
        { kind: "skills", title: "Bảng chữ", children: [{ type: "list", items: toneRows }] },
      ],
    },
  })
  return { ...cv, doc: { ...cv.doc, attrs: { design: { ...designOf(cv.doc), font } } } }
}
