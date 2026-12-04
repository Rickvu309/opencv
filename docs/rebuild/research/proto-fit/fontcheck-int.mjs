import { chromium, webkit, firefox } from "playwright"
const url = "file://" + process.cwd() + "/cv-int.html"
for (const [name, bt] of Object.entries({ chromium, webkit, firefox })) {
  const b = await bt.launch()
  const p = await b.newPage()
  await p.goto(url)
  for (const ff of ["Inter", '"Be Vietnam Pro"', "serif"]) {
    const r = await p.evaluate(async (f) => {
      document.body.style.setProperty("--ff", f)
      await document.fonts.ready
      await new Promise((r) => setTimeout(r, 300))
      const st = [...document.fonts]
        .map((x) => x.family + ":" + x.weight + ":" + x.status)
        .filter((s) => !s.endsWith("unloaded"))
      const pg = document.getElementById("page")
      const lines = []
      for (const el of pg.querySelectorAll("h1,p,li,.row span,h2")) {
        const rg = document.createRange()
        rg.selectNodeContents(el)
        lines.push(new Set([...rg.getClientRects()].map((x) => Math.round(x.top))).size)
      }
      return {
        h: pg.getBoundingClientRect().height.toFixed(2),
        loaded: st.join(","),
        lines: lines.join(""),
        check: document.fonts.check("16px " + f, "ệ"),
      }
    }, ff)
    console.log(name.padEnd(9), ff.padEnd(16), r.h, r.lines, r.check, r.loaded)
  }
  await b.close()
}
