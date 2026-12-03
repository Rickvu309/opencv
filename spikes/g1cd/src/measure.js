export function measureLoaded(win) {
  const el = win.document.getElementById("content");
  const cs = win.getComputedStyle(win.document.documentElement);
  const limit = Number.parseFloat(cs.getPropertyValue("--content-limit")) || 0;
  const lh = Number.parseFloat(cs.getPropertyValue("--lh"));
  const height = el.getBoundingClientRect().height;
  return { height, lh, limit };
}

export function verdictOf(height, limit, lh) {
  const overflowPx = Math.max(0, height - limit);
  return {
    fits: height <= limit,
    overflowPx: Number(overflowPx.toFixed(2)),
    linesOver: overflowPx > 0 ? Math.ceil(overflowPx / lh) : 0,
    spareLines: height <= limit ? Number(((limit - height) / lh).toFixed(2)) : 0,
  };
}

export async function fontsReady(win) {
  await win.document.fonts.ready;
  const faces = [...win.document.fonts];
  const errors = faces.filter((f) => f.status === "error").map((f) => `${f.family} ${f.weight}`);
  const loaded = faces.filter((f) => f.status === "loaded").map((f) => `${f.family} ${f.weight}`);
  return { loaded, errors };
}

// Right-aligned date variants that need layout: date-tab sets each title's tab stop, date-enfill fills the gap with en spaces.
export function fillDateGaps(win) {
  const doc = win.document;
  const content = doc.getElementById("content").getBoundingClientRect();
  for (const h3 of doc.querySelectorAll(".head h3")) {
    const date = h3.querySelector(".date");
    if (!date) continue;
    const stop = content.right - h3.getBoundingClientRect().left - date.getBoundingClientRect().width;
    h3.style.tabSize = `${stop}px`;
  }
  for (const fill of doc.querySelectorAll(".head .fill:empty")) {
    const probe = doc.createElement("span");
    probe.textContent = "\u2002".repeat(20);
    fill.append(probe);
    const en = probe.getBoundingClientRect().width / 20;
    probe.remove();
    fill.textContent = "\u2002".repeat(Math.floor(fill.getBoundingClientRect().width / en));
  }
}
