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
