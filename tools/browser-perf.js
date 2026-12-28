/* IRONBLOOD browser performance probe (update + draw loop).
   Not loaded by the game. Run it from the DevTools console on the game page
   while a run is active (or paste it into the browser test harness):
     const p = await IRONBLOOD_PERF(4000);  // sample 4 seconds
     console.table(p);
   It samples requestAnimationFrame deltas, counts live particles and returns
   frame statistics. Compare the numbers before and after an optimisation. */
(function (root) {
  'use strict';
  /**
   * Sample frame times for a number of milliseconds.
   * @param {number} [ms=4000] sampling window
   * @returns {Promise<{frames: number, avgMs: number, p50Ms: number, p95Ms: number, maxMs: number, fps: number}>}
   */
  function ironbloodPerf(ms) {
    return new Promise((resolve) => {
      const deltas = [];
      const rawMs = Number(ms);
      const windowMs = Number.isFinite(rawMs) && rawMs > 0 ? rawMs : 4000;
      let last = performance.now();
      const end = last + windowMs;
      function tick(now) {
        deltas.push(now - last);
        last = now;
        if (now < end) { requestAnimationFrame(tick); return; }
        const sorted = deltas.slice(1).sort((a, b) => a - b);
        if (!sorted.length) {
          resolve({ frames: 0, avgMs: 0, p50Ms: 0, p95Ms: 0, maxMs: 0, fps: 0 });
          return;
        }
        const avg = sorted.reduce((s, v) => s + v, 0) / sorted.length;
        const pick = (q) => Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] * 10) / 10;
        resolve({
          frames: sorted.length,
          avgMs: Math.round(avg * 10) / 10,
          p50Ms: pick(0.5),
          p95Ms: pick(0.95),
          maxMs: pick(1),
          fps: avg > 0 ? Math.round(1000 / avg * 10) / 10 : 0
        });
      }
      requestAnimationFrame(tick);
    });
  }
  root.IRONBLOOD_PERF = ironbloodPerf;
})(typeof window !== 'undefined' ? window : globalThis);
