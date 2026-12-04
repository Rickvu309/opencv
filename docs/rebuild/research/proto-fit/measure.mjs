import { chromium, webkit, firefox } from "playwright"
import fs from "node:fs"
const url = "file://" + process.cwd() + "/cv.html"
const fonts = ["Inter", '"Be Vietnam Pro"']
const probe = () => {
  const page = document.getElementById("page")
  const lines = []
  for (const el of page.querySelectorAll("h1,p,li,.row span,h2")) {
    const r = document.createRange()
    r.selectNodeContents(el)
    const tops = new Set([...r.getClientRects()].map((x) => Math.round(x.top)))
    lines.push(tops.size)
  }
  return {
    height: page.getBoundingClientRect().height,
    lines,
    missing: [...document.fonts].filter((f) => f.status === "error").length,
  }
}
const res = {}
for (const ff of fonts) {
  for (const [name, bt] of Object.entries({ chromium, webkit, firefox })) {
    const b = await bt.launch()
    const p = await b.newPage({ deviceScaleFactor: 2 })
    await p.goto(url)
    await p.evaluate((f) => document.body.style.setProperty("--ff", f), ff)
    await p.evaluate(() => document.fonts.ready)
    await p.waitForTimeout(300)
    res[`${ff}|${name}`] = await p.evaluate(probe)
    await p.screenshot({ path: `out/${name}-${ff.replace(/\W/g, "")}.png`, fullPage: true })
    if (name === "chromium") {
      await p.emulateMedia({ media: "print" })
      const pdf = await p.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true })
      fs.writeFileSync(`out/cv-${ff.replace(/\W/g, "")}.pdf`, pdf)
      res[`${ff}|chromium-pdf`] = {
        pages: (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) || []).length,
        ...(await p.evaluate(probe)),
      }
    }
    await b.close()
  }
}
const a4px = (297 / 25.4) * 96
for (const [k, v] of Object.entries(res))
  console.log(
    k.padEnd(30),
    "h=" + v.height.toFixed(2),
    "fill=" + ((v.height / a4px) * 100).toFixed(2) + "%",
    "lines=" + v.lines.join(""),
    v.pages ? "pdfPages=" + v.pages : "",
    v.missing ? "FONTERR" : "",
  )
for (const ff of fonts) {
  const base = res[`${ff}|chromium`].lines
  for (const n of ["webkit", "firefox"]) {
    const d = res[`${ff}|${n}`].lines.map((x, i) => x - base[i]).filter(Boolean).length
    console.log(`${ff} ${n} vs chromium: ${d} of ${base.length} text runs break differently`)
  }
}
