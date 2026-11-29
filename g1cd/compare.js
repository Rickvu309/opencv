export const BAND_PX = 20;

export function compareRun(server, run, bandPx = BAND_PX) {
  const byId = new Map(server.map((s) => [s.id, s]));
  const rows = run.results.map((r) => {
    const s = byId.get(r.id);
    const serverDistance = Number((s.height - s.limit).toFixed(2));
    const agrees = r.fits === s.fits;
    const inBand = Math.abs(serverDistance) <= bandPx;
    return {
      id: r.id,
      class: s.class,
      serverHeight: s.height,
      height: r.height,
      deltaPx: Number((r.height - s.height).toFixed(2)),
      limit: s.limit,
      serverDistance,
      serverFits: s.fits,
      fits: r.fits,
      agrees,
      inBand,
      fontErrors: r.fontErrors?.length ?? 0,
    };
  });
  const missing = server.filter((s) => !run.results.some((r) => r.id === s.id)).map((s) => s.id);
  const disagree = rows.filter((x) => !x.agrees);
  const outsideBand = disagree.filter((x) => !x.inBand);
  const deltas = rows.map((x) => Math.abs(x.deltaPx));
  return {
    measured: rows.length,
    missing,
    agree: rows.length - disagree.length,
    disagreeInBand: disagree.filter((x) => x.inBand).map((x) => x.id),
    disagreeOutsideBand: outsideBand.map((x) => x.id),
    maxAbsDeltaPx: deltas.length ? Math.max(...deltas) : null,
    exactHeight: rows.filter((x) => x.deltaPx === 0).length,
    fontErrorCvs: rows.filter((x) => x.fontErrors > 0).map((x) => x.id),
    pass: missing.length === 0 && outsideBand.length === 0 && rows.every((x) => x.fontErrors === 0),
    rows,
  };
}
