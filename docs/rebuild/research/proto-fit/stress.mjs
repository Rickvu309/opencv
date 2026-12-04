import { chromium, webkit, firefox } from "playwright"
const words =
  "Nguyễn Thị Thuỳ Linh phối hợp triển khai chiến dịch mạng xã hội tăng trưởng lượt theo dõi khách hàng doanh nghiệp thương hiệu Thành phố Hồ Chí Minh đại học kinh tế học bổng khuyến khích kỹ năng phân tích dữ liệu quản lý dự án truyền thông sáng tạo tiếng Anh IELTS Google Analytics 38% 100.000 lượt xem quý năm 2025 tình nguyện viên gây quỹ hướng dẫn nghiên cứu thị trường báo cáo".split(
    " ",
  )
let seed = 7
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const paras = Array.from({ length: 400 }, () =>
  Array.from(
    { length: 8 + Math.floor(rnd() * 40) },
    () => words[Math.floor(rnd() * words.length)],
  ).join(" "),
)
const html = `<!doctype html><meta charset=utf-8>
<link rel=stylesheet href="node_modules/@fontsource/inter/400.css"><link rel=stylesheet href="node_modules/@fontsource/be-vietnam-pro/400.css">
<style>body{margin:0;font-size:10.5pt;line-height:1.4}div.c{width:170mm}p{margin:0}</style><div class=c>${paras.map((p) => `<p>${p}</p>`).join("")}</div>`
;(await import("node:fs")).writeFileSync("stress.html", html)
const out = {}
for (const ff of ["Inter", "Be Vietnam Pro"])
  for (const [n, bt] of Object.entries({ chromium, webkit, firefox })) {
    const b = await bt.launch()
    const p = await b.newPage()
    await p.goto("file://" + process.cwd() + "/stress.html")
    out[ff + "|" + n] = await p.evaluate(async (ff) => {
      document.body.style.fontFamily = `"${ff}"`
      await document.fonts.ready
      await Promise.all(
        [...document.fonts]
          .filter((f) => f.family.includes(ff))
          .map((f) => f.load().catch(() => 0)),
      )
      const loaded = [...document.fonts]
        .filter((f) => f.status === "loaded")
        .map((f) => f.family + f.unicodeRange.slice(0, 12))
      const w = (() => {
        const s = document.createElement("span")
        s.textContent = "Nguyễn Thị Thuỳ Linh"
        document.body.append(s)
        const x = s.getBoundingClientRect().width
        s.remove()
        return x
      })()
      const lines = [...document.querySelectorAll("p")].map((el) => {
        const r = document.createRange()
        r.selectNodeContents(el)
        return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size
      })
      return { w, loaded: loaded.length, lines }
    }, ff)
    await b.close()
  }
for (const [k, v] of Object.entries(out))
  console.log(
    k.padEnd(24),
    "sampleWidth=" + v.w.toFixed(3),
    "facesLoaded=" + v.loaded,
    "totalLines=" + v.lines.reduce((a, b) => a + b),
  )
for (const ff of ["Inter", "Be Vietnam Pro"])
  for (const n of ["webkit", "firefox"]) {
    const a = out[ff + "|chromium"].lines,
      b = out[ff + "|" + n].lines
    console.log(
      `${ff}: ${n} vs chromium differ in ${a.filter((x, i) => x !== b[i]).length}/400 paragraphs`,
    )
  }
