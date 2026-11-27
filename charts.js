/* charts.js — tiny canvas line-chart (no dependencies) */
(function (g) {
  'use strict';
  /* Drawing code is written with dark-theme colours; in light theme tc() swaps each one for a
     darker equivalent that reads on white. Works on a single colour or on a whole SVG string. */
  const LIGHT = {
    '#c39bd3': '#8e4fa6', 'rgba(195,155,211,': 'rgba(142,79,166,', '#7fbf9a': '#2f8452', 'rgba(127,191,154,': 'rgba(47,132,82,',
    '#6cb6c9': '#2a7a90', 'rgba(108,182,201,': 'rgba(42,122,144,', '#9dcfdb': '#2a7a90', '#d9b45f': '#9a7012', 'rgba(217,180,95,': 'rgba(154,112,18,',
    '#d9706f': '#c0443f', 'rgba(217,112,111,': 'rgba(192,68,63,', '#8fa8d8': '#3f63a8', '#d98aa6': '#b04a72', '#b8bcd8': '#5a5f8a', '#dbb8e6': '#a46cbc',
    '#a77bc0': '#7b4598', '#d690b0': '#a84f78', '#b5dcc4': '#4f9a6c', '#5fa880': '#1f6e40', '#9ccf7f': '#4d8a2c',
    '#fff': '#1d2228', '#e3e7ec': '#1d2228', '#8a94a1': '#5b6470', '#5b6470': '#7c8592', '#6b7480': '#6b7480',
    '#26312c': '#d5e1d8', '#121517': '#f1f4f2', '#262030': '#efe6f3', '#18201b': '#e6f1ea', '#2c3a31': '#c4dacb', '#2e2a22': '#efe6cf',
    'rgba(255,255,255,': 'rgba(0,0,0,', '35%,66%)': '50%,40%)'
  };
  const keys = Object.keys(LIGHT).sort((a, b) => b.length - a.length).map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const RE = new RegExp(keys.join('|'), 'g');
  const isLight = () => document.documentElement.dataset.theme === 'light';
  g.tc = s => (typeof s === 'string' && isLight()) ? s.replace(RE, m => LIGHT[m]) : s;
  g.themeCtx = c => {
    if (c._themed) return c; c._themed = true;
    const P = CanvasRenderingContext2D.prototype;
    ['fillStyle', 'strokeStyle', 'shadowColor'].forEach(k => { const d = Object.getOwnPropertyDescriptor(P, k);
      Object.defineProperty(c, k, { get() { return d.get.call(c); }, set(v) { d.set.call(c, g.tc(v)); } }); });
    ['createLinearGradient', 'createRadialGradient'].forEach(f => { const o = c[f].bind(c); c[f] = (...a) => { const gr = o(...a); const ad = gr.addColorStop.bind(gr); gr.addColorStop = (t, col) => ad(t, g.tc(col)); return gr; }; });
    return c;
  };
  function niceStep(range, n) {
    const raw = range / Math.max(n, 1), p = Math.pow(10, Math.floor(Math.log10(raw))), m = raw / p;
    return (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p;
  }
  class LineChart {
    constructor(host) {
      this.host = typeof host === 'string' ? document.getElementById(host) : host;
      this.cv = document.createElement('canvas'); this.host.appendChild(this.cv);
      this.tip = document.createElement('div'); this.tip.className = 'tip'; this.host.appendChild(this.tip);
      this.ctx = g.themeCtx(this.cv.getContext('2d')); this.opt = {}; this.mx = null;
      this.cv.addEventListener('mousemove', e => { const r = this.cv.getBoundingClientRect(); this.mx = e.clientX - r.left; this.draw(); });
      this.cv.addEventListener('mouseleave', () => { this.mx = null; this.tip.style.display = 'none'; this.draw(); });
      new ResizeObserver(() => this.draw()).observe(this.host);
    }
    set(opt) { this.opt = opt; this.draw(); }
    draw() {
      const o = this.opt; if (!o.series) return;
      const dpr = window.devicePixelRatio || 1, W = this.host.clientWidth, H = this.host.clientHeight;
      if (!W || !H) return;
      this.cv.width = W * dpr; this.cv.height = H * dpr;
      const c = this.ctx; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
      const L = 56, R = 14, T = 12, B = 34, pw = W - L - R, ph = H - T - B;
      const xs = [], ys = [];
      o.series.forEach(s => s.pts.forEach(p => { if (isFinite(p[0])) xs.push(p[0]); if (isFinite(p[1])) ys.push(p[1]); }));
      (o.hlines || []).forEach(h => ys.push(h.y));
      if (!xs.length) return;
      let x0 = o.xmin ?? Math.min(...xs), x1 = o.xmax ?? Math.max(...xs);
      let y0 = o.ymin ?? Math.min(...ys), y1 = o.ymax ?? Math.max(...ys);
      if (y1 - y0 < 1e-9) { y1 += 1; y0 -= 1; }
      const pad = (y1 - y0) * 0.06; if (o.ymin === undefined) y0 -= pad; if (o.ymax === undefined) y1 += pad;
      const lg = !!o.xlog && x0 > 0;
      const fx = v => L + (lg ? (Math.log10(v) - Math.log10(x0)) / (Math.log10(x1) - Math.log10(x0)) : (v - x0) / (x1 - x0)) * pw;
      const ix = px => { const t = (px - L) / pw; return lg ? Math.pow(10, Math.log10(x0) + t * (Math.log10(x1) - Math.log10(x0))) : x0 + t * (x1 - x0); };
      const fy = v => T + (1 - (v - y0) / (y1 - y0)) * ph;
      // grid
      c.font = '10px JetBrains Mono, monospace'; c.strokeStyle = 'rgba(108,182,201,.09)'; c.fillStyle = '#6b7480'; c.lineWidth = 1;
      const ys_ = niceStep(y1 - y0, 6);
      for (let v = Math.ceil(y0 / ys_) * ys_; v <= y1 + 1e-9; v += ys_) {
        const y = fy(v); c.beginPath(); c.moveTo(L, y); c.lineTo(L + pw, y); c.stroke();
        c.textAlign = 'right'; c.fillText(+v.toFixed(6) + '', L - 6, y + 3);
      }
      c.textAlign = 'center';
      if (lg) {
        for (let e = Math.floor(Math.log10(x0)); e <= Math.ceil(Math.log10(x1)); e++) for (const m of [1, 2, 5]) {
          const v = m * Math.pow(10, e); if (v < x0 || v > x1) continue;
          const x = fx(v); c.beginPath(); c.moveTo(x, T); c.lineTo(x, T + ph); c.stroke(); c.fillText(fmtNum(v), x, T + ph + 14);
        }
      } else {
        const xs_ = niceStep(x1 - x0, 8);
        for (let v = Math.ceil(x0 / xs_) * xs_; v <= x1 + 1e-9; v += xs_) {
          const x = fx(v); c.beginPath(); c.moveTo(x, T); c.lineTo(x, T + ph); c.stroke(); c.fillText(fmtNum(v), x, T + ph + 14);
        }
      }
      c.fillStyle = '#8a94a1'; c.fillText(o.xlabel || '', L + pw / 2, H - 4);
      c.save(); c.translate(12, T + ph / 2); c.rotate(-Math.PI / 2); c.fillText(o.ylabel || '', 0, 0); c.restore();
      c.strokeStyle = 'rgba(108,182,201,.35)'; c.strokeRect(L + .5, T + .5, pw, ph);
      c.save(); c.beginPath(); c.rect(L, T, pw, ph); c.clip();
      // hlines
      (o.hlines || []).forEach(h => {
        const y = fy(h.y); c.strokeStyle = h.color || 'rgba(217,180,95,.6)'; c.setLineDash([4, 4]); c.lineWidth = 1;
        c.beginPath(); c.moveTo(L, y); c.lineTo(L + pw, y); c.stroke(); c.setLineDash([]);
        if (h.label) { c.fillStyle = h.color || '#d9b45f'; c.textAlign = 'left'; c.fillText(h.label, L + 6, y - 4); }
      });
      // marker
      if (o.marker !== undefined && o.marker >= x0 && o.marker <= x1) {
        const x = fx(o.marker); c.strokeStyle = 'rgba(255,255,255,.55)'; c.setLineDash([2, 3]);
        c.beginPath(); c.moveTo(x, T); c.lineTo(x, T + ph); c.stroke(); c.setLineDash([]);
      }
      // series
      o.series.forEach(s => {
        c.strokeStyle = s.color; c.lineWidth = s.width || 2; c.setLineDash(s.dash || []);
        c.shadowColor = s.color; c.shadowBlur = 0;
        c.beginPath(); let pen = false, py = null;
        s.pts.forEach(p => {
          if (!isFinite(p[1]) || !isFinite(p[0]) || p[0] < x0 || p[0] > x1) { pen = false; return; }
          const x = fx(p[0]), y = fy(Math.max(y0 - 1e6, Math.min(y1 + 1e6, p[1])));
          if (!pen) { c.moveTo(x, y); pen = true; } else if (s.step) { c.lineTo(x, py); c.lineTo(x, y); } else c.lineTo(x, y);
          py = y;
        });
        c.stroke(); c.shadowBlur = 0; c.setLineDash([]);
        if (s.fill) {
          c.lineTo(fx(s.pts[s.pts.length - 1][0]), T + ph); c.lineTo(fx(s.pts[0][0]), T + ph); c.closePath();
          const gr = c.createLinearGradient(0, T, 0, T + ph); gr.addColorStop(0, s.fill); gr.addColorStop(1, 'transparent');
          c.fillStyle = gr; c.fill();
        }
      });
      c.restore();
      // hover
      if (this.mx !== null && this.mx >= L && this.mx <= L + pw) {
        const xv = ix(this.mx);
        c.strokeStyle = 'rgba(108,182,201,.6)'; c.beginPath(); c.moveTo(this.mx, T); c.lineTo(this.mx, T + ph); c.stroke();
        let html = `<b style="color:var(--tx)">${(o.xfmt || fmtNum)(xv)} ${o.xunit || ''}</b>`;
        o.series.forEach(s => {
          if (s.noTip) return;
          let best = null, bd = Infinity;
          s.pts.forEach(p => { const d = Math.abs((lg ? Math.log10(p[0]) - Math.log10(xv) : p[0] - xv)); if (d < bd) { bd = d; best = p; } });
          if (best && isFinite(best[1])) {
            c.fillStyle = s.color; c.beginPath(); c.arc(fx(best[0]), fy(best[1]), 3.5, 0, 7); c.fill();
            html += `<br><span style="color:${s.color}">■</span> ${s.name}: ${(o.yfmt || (v => v.toFixed(2)))(best[1])} ${o.yunit || ''}`;
          }
        });
        this.tip.innerHTML = html; this.tip.style.display = 'block';
        const tw = this.tip.offsetWidth; this.tip.style.left = Math.min(this.mx + 12, W - tw - 4) + 'px'; this.tip.style.top = T + 6 + 'px';
      }
    }
  }
  function fmtNum(v) {
    const a = Math.abs(v);
    if (a >= 1000) return (v / 1000).toFixed(a >= 10000 ? 0 : 1) + 'k';
    if (a >= 10) return v.toFixed(0);
    if (a >= 1) return v.toFixed(1).replace(/\.0$/, '');
    if (a === 0) return '0';
    return v.toPrecision(2);
  }
  g.LineChart = LineChart;
})(window);
