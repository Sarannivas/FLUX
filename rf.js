/* ==========================================================================
   rf.js — Radio-telemetry link-budget engine
   All formulas are standard, published models (see THEORY tab / README):
     • Free-space path loss ............ ITU-R P.525-4
     • Knife-edge / earth-bulge diffraction ITU-R P.526-15 (eq. 31, single edge)
     • Fresnel zone & k-factor earth ... ITU-R P.530 / P.526
     • Gaseous absorption .............. ITU-R P.676 (sea-level, tabulated)
     • Rain specific attenuation ....... ITU-R P.838-3 (k, α coefficients)
     • Rain effective path ............. ITU-R P.530 (d0 = 35·e^-0.015R)
     • Thermal noise ................... kT0B, T0 = 290 K (-173.98 dBm/Hz)
     • OFDM MCS SNR thresholds ......... IEEE 802.11-2016 min. sensitivity tables
     • LoRa SNR / bit-rate ............. Semtech SX1276/77/78 datasheet
     • Antenna pattern ................. 3GPP TR 38.901 Table 7.3-1 (parabolic)
     • Half-wave dipole pattern ........ exact cos(π/2·sinθ)/cosθ
     • Doppler ICI ..................... Li & Cimini, IEEE Trans. Commun. 49(3), 2001:
                                         P_ICI ≤ (2π·fd·Ts)²/12 = (π·ε)²/3,  ε = fd/Δf
     • Coax attenuation ................ Manufacturer datasheet tables (log-log interp.)
     • Shannon–Hartley capacity bound
   ========================================================================== */
(function (global) {
  'use strict';

  const C = 299792458;              // m/s
  const R_EARTH = 6371000;          // m
  const KT0_DBM_HZ = -173.975;      // 10·log10(k·290 K·1000)
  const L10 = Math.log10;
  const dB2lin = d => Math.pow(10, d / 10);
  const lin2dB = l => 10 * L10(Math.max(l, 1e-300));
  const deg = r => r * 180 / Math.PI;
  const rad = d => d * Math.PI / 180;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

  /* ----------------------------------------------------------- basics */
  function fsplDb(distM, fHz) { return 20 * L10(4 * Math.PI * Math.max(distM, 0.01) * fHz / C); }
  function noiseFloorDbm(bwHz, nfDb) { return KT0_DBM_HZ + 10 * L10(bwHz) + nfDb; }
  function fresnelRadius(d1, d2, fHz, n = 1) {
    const d = d1 + d2; if (d <= 0 || d1 <= 0 || d2 <= 0) return 0;
    return Math.sqrt(n * (C / fHz) * d1 * d2 / d);
  }
  function earthBulge(d1, d2, k) { return d1 * d2 / (2 * k * R_EARTH); }
  function radioHorizon(h, k) { return Math.sqrt(2 * k * R_EARTH * Math.max(h, 0)); }
  /** ITU-R P.526-15 eq.(31) — single knife edge, valid for v > -0.78 */
  function knifeEdgeLoss(v) { return v <= -0.78 ? 0 : 6.9 + 20 * L10(Math.sqrt((v - 0.1) ** 2 + 1) + v - 0.1); }

  /* ------------------------------------------------- interpolation */
  function interpLogLog(table, x) {
    if (x <= table[0][0]) return table[0][1] * Math.pow(x / table[0][0], logSlope(table, 0));
    for (let i = 1; i < table.length; i++) {
      if (x <= table[i][0]) {
        const [x0, y0] = table[i - 1], [x1, y1] = table[i];
        const t = (L10(x) - L10(x0)) / (L10(x1) - L10(x0));
        return Math.pow(10, L10(y0) + t * (L10(y1) - L10(y0)));
      }
    }
    const n = table.length - 1;
    return table[n][1] * Math.pow(x / table[n][0], logSlope(table, n - 1));
  }
  function logSlope(t, i) { return (L10(t[i + 1][1]) - L10(t[i][1])) / (L10(t[i + 1][0]) - L10(t[i][0])); }

  /* ---------------------------------- atmospheric gas (ITU-R P.676) */
  // dB/km, sea level, 1013 hPa, 15 °C, 7.5 g/m³ water vapour (oxygen + water vapour)
  const GAS_TABLE = [[0.1, 0.0035], [1, 0.0054], [2, 0.0068], [3, 0.0072], [5, 0.0081], [8, 0.0096],
    [10, 0.0115], [12, 0.016], [15, 0.03], [18, 0.065], [20, 0.1], [22, 0.18], [25, 0.13], [30, 0.11], [40, 0.15]];
  function gasAttenDbPerKm(fGHz) { return interpLogLog(GAS_TABLE, clamp(fGHz, 0.1, 40)); }

  /* ------------------------------------------ rain (ITU-R P.838-3) */
  // f GHz, kH, αH, kV, αV
  const RAIN_TABLE = [
    [1, 0.0000259, 0.9691, 0.0000308, 0.8592], [1.5, 0.0000443, 1.0185, 0.0000574, 0.8957],
    [2, 0.0000847, 1.0664, 0.0000998, 0.9490], [2.5, 0.0001321, 1.1209, 0.0001464, 1.0085],
    [3, 0.0001390, 1.2322, 0.0001942, 1.0688], [3.5, 0.0001155, 1.4189, 0.0002346, 1.1387],
    [4, 0.0001071, 1.6009, 0.0002461, 1.2476], [5, 0.0002162, 1.6969, 0.0002428, 1.5317],
    [6, 0.0007056, 1.5900, 0.0004878, 1.5728], [7, 0.001915, 1.4810, 0.001425, 1.4745],
    [8, 0.004115, 1.3905, 0.003450, 1.3797], [9, 0.007535, 1.3155, 0.006691, 1.2895],
    [10, 0.01217, 1.2571, 0.01129, 1.2156], [12, 0.02386, 1.1825, 0.02455, 1.1216],
    [15, 0.04481, 1.1233, 0.05008, 1.0440], [20, 0.09164, 1.0568, 0.09611, 0.9847],
    [25, 0.1571, 0.9991, 0.1533, 0.9491], [30, 0.2403, 0.9485, 0.2291, 0.9129]];
  function rainCoeffs(fGHz) {
    const f = clamp(fGHz, 1, 30);
    let i = 1; while (i < RAIN_TABLE.length - 1 && RAIN_TABLE[i][0] < f) i++;
    const a = RAIN_TABLE[i - 1], b = RAIN_TABLE[i];
    const t = (L10(f) - L10(a[0])) / (L10(b[0]) - L10(a[0]));
    const lk = (x, y) => Math.pow(10, L10(x) + t * (L10(y) - L10(x)));
    const li = (x, y) => x + t * (y - x);
    // use the larger (horizontal) of H/V → conservative for unknown/rotating polarisation
    let kH = lk(a[1], b[1]), aH = li(a[2], b[2]);
    if (fGHz < 1) kH *= Math.pow(fGHz, 2); // negligible below 1 GHz
    return { k: kH, alpha: aH };
  }
  function rainAttenDb(fGHz, rateMmH, pathKm) {
    if (!rateMmH || rateMmH <= 0 || pathKm <= 0) return 0;
    const { k, alpha } = rainCoeffs(fGHz);
    const gammaR = k * Math.pow(rateMmH, alpha);                 // dB/km
    const d0 = 35 * Math.exp(-0.015 * Math.min(rateMmH, 100));   // km
    const dEff = pathKm / (1 + pathKm / d0);
    return gammaR * dEff;
  }

  /* --------------------------------------------- coaxial cable loss */
  // Attenuation in dB per 100 ft at frequency (MHz) — manufacturer datasheet tables
  // (Times Microwave LMR® series; RG types = typical MIL-C-17 values). Interpolated log-log.
  const CABLES = {
    'LMR-100A': { label: 'LMR-100A (2.8 mm)', t: [[30, 3.9], [150, 8.9], [450, 15.8], [900, 22.8], [1500, 29.9], [1800, 32.9], [2500, 39.2], [5800, 63.2]] },
    'LMR-195':  { label: 'LMR-195 (4.9 mm)',  t: [[30, 2.0], [150, 4.4], [450, 7.8], [900, 11.1], [1500, 14.5], [1800, 15.9], [2500, 18.8], [5800, 29.4]] },
    'LMR-200':  { label: 'LMR-200 (5.0 mm)',  t: [[30, 1.8], [150, 4.0], [450, 7.0], [900, 9.9], [1500, 12.9], [1800, 14.2], [2500, 16.9], [5800, 26.4]] },
    'LMR-240':  { label: 'LMR-240 (6.1 mm)',  t: [[30, 1.3], [150, 3.0], [450, 5.3], [900, 7.6], [1500, 9.9], [1800, 10.9], [2500, 12.9], [5800, 20.4]] },
    'LMR-400':  { label: 'LMR-400 (10.3 mm)', t: [[30, 0.7], [150, 1.5], [450, 2.7], [900, 3.9], [1500, 5.1], [1800, 5.7], [2500, 6.8], [5800, 10.8]] },
    'LMR-600':  { label: 'LMR-600 (15.0 mm)', t: [[30, 0.4], [150, 1.0], [450, 1.7], [900, 2.5], [1500, 3.3], [1800, 3.7], [2500, 4.4], [5800, 7.3]] },
    'RG-58':    { label: 'RG-58 (typ.)',      t: [[50, 3.3], [100, 4.9], [400, 10.8], [1000, 18.5], [2400, 30.0], [5800, 52.0]] },
    'RG-174':   { label: 'RG-174 (typ.)',     t: [[50, 6.6], [100, 8.9], [400, 19.0], [1000, 32.0], [2400, 52.0], [5800, 85.0]] },
    'RG-316':   { label: 'RG-316 (typ.)',     t: [[50, 5.0], [100, 8.3], [400, 16.0], [1000, 26.0], [2400, 41.0], [5800, 66.0]] },
    'custom':   { label: 'Custom (dB/m @ freq)', t: null },
    'none':     { label: 'No cable (direct mount)', t: null }
  };
  const FT_PER_M = 3.28084;
  /** returns { perM, cableDb, connDb, totalDb } */
  function cableLoss(port, fMHz) {
    const type = port.cableType || 'none';
    const len = Math.max(0, +port.cableLenM || 0);
    let perM = 0;
    if (type === 'custom') perM = Math.max(0, +port.cableDbPerM || 0);
    else if (CABLES[type] && CABLES[type].t) perM = interpLogLog(CABLES[type].t, fMHz) / 100 * FT_PER_M;
    const cableDb = type === 'none' ? 0 : perM * len;
    const connDb = Math.max(0, +port.connectors || 0) * Math.max(0, +port.connLossDb || 0);
    return { perM, cableDb, connDb, totalDb: cableDb + connDb };
  }

  /* ------------------------------------------------- antenna library */
  // gain dBi, HPBW az/el (deg), SLA (pattern floor below peak, dB), polarisation, pattern model
  const ANTENNAS = {
    dipole:     { label: 'Half-wave dipole (omni)',        gain: 2.15, az: 360, el: 78,  sla: 30, pol: 'V',    pattern: 'dipole' },
    whip:       { label: '¼-wave whip / monopole',         gain: 2.0,  az: 360, el: 80,  sla: 25, pol: 'V',    pattern: 'dipole' },
    blade:      { label: 'Blade antenna (aircraft)',       gain: 1.0,  az: 360, el: 90,  sla: 20, pol: 'V',    pattern: 'gauss' },
    collinear5: { label: 'Omni collinear 5 dBi',           gain: 5.0,  az: 360, el: 32,  sla: 20, pol: 'V',    pattern: 'gauss' },
    collinear8: { label: 'Omni collinear 8 dBi',           gain: 8.0,  az: 360, el: 16,  sla: 20, pol: 'V',    pattern: 'gauss' },
    collinear12:{ label: 'Omni collinear 12 dBi',          gain: 12.0, az: 360, el: 7,   sla: 20, pol: 'V',    pattern: 'gauss' },
    clover:     { label: 'Cloverleaf / pagoda (CP omni)',  gain: 1.5,  az: 360, el: 100, sla: 15, pol: 'RHCP', pattern: 'gauss' },
    patch:      { label: 'Patch 8 dBi',                    gain: 8.0,  az: 70,  el: 65,  sla: 25, pol: 'V',    pattern: 'gauss' },
    sector:     { label: 'Sector 90° 14 dBi',              gain: 14.0, az: 90,  el: 9,   sla: 25, pol: 'V',    pattern: 'gauss' },
    helical:    { label: 'Helical 12 dBi (RHCP)',          gain: 12.0, az: 40,  el: 40,  sla: 25, pol: 'RHCP', pattern: 'gauss' },
    yagi:       { label: 'Yagi 12 dBi',                    gain: 12.0, az: 45,  el: 40,  sla: 25, pol: 'V',    pattern: 'gauss' },
    panel18:    { label: 'Flat panel 18 dBi',              gain: 18.0, az: 20,  el: 20,  sla: 30, pol: 'V',    pattern: 'gauss' },
    dish24:     { label: 'Parabolic grid 24 dBi',          gain: 24.0, az: 8,   el: 8,   sla: 35, pol: 'V',    pattern: 'gauss' },
    custom:     { label: 'Custom antenna (my own dBi)',               gain: 5.0,  az: 360, el: 30,  sla: 20, pol: 'V',    pattern: 'gauss' }
  };
  /** Beam widths consistent with a gain (dBi). Directional: G ≈ 26000/(θaz·θel) (Stutzman & Thiele,
   *  Antenna Theory and Design, eq. 2-34 · aspect ratio θaz/θel kept). Omni: G ≈ 101/θel (McDonald 1978 approximation). */
  function beamFromGain(port) {
    const g = Math.pow(10, port.gain / 10), cl = (x, a, b) => Math.min(Math.max(x, a), b);
    if ((port.hpbwAz || 360) >= 360) { port.hpbwEl = +cl(101 / g, 2, 180).toFixed(1); return port; }
    const r = (port.hpbwAz || 60) / (port.hpbwEl || 60), el = Math.sqrt(26000 / g / r);
    port.hpbwEl = +cl(el, 1, 180).toFixed(1); port.hpbwAz = +cl(el * r, 1, 300).toFixed(1); return port;
  }
  const POLS = { V: { lin: 90 }, H: { lin: 0 }, '+45': { lin: 45 }, '-45': { lin: 135 }, RHCP: { cp: 'R' }, LHCP: { cp: 'L' } };

  function wrap180(a) { a = ((a + 180) % 360 + 360) % 360 - 180; return a; }

  /** Gain (dBi) of a port antenna in the direction of the peer at elevation elDeg */
  function antennaGain(port, elDeg) {
    const a = port;
    const sla = a.sla || 25;
    const omni = (a.hpbwAz || 360) >= 360;
    let loss;
    if (a.pattern === 'dipole') {
      const t = rad(wrap180(elDeg - (a.tilt || 0)));
      const c = Math.cos(t);
      const f = Math.abs(c) < 1e-9 ? 0 : Math.cos(Math.PI / 2 * Math.sin(t)) / c;
      loss = Math.min(-20 * L10(Math.max(Math.abs(f), 1e-9)), sla);
    } else {
      let offEl, offAz;
      if (omni) { offEl = wrap180(elDeg - (a.tilt || 0)); offAz = 0; }
      else if (a.aim === 'track') { const e = Math.abs(a.pointErr || 0); offEl = e / Math.SQRT2; offAz = e / Math.SQRT2; }
      else { offEl = wrap180(elDeg - (a.tilt || 0)); offAz = a.azOff || 0; }
      const Av = Math.min(12 * (offEl / a.hpbwEl) ** 2, sla);
      const Ah = omni ? 0 : Math.min(12 * (offAz / a.hpbwAz) ** 2, sla);
      loss = Math.min(Av + Ah, sla);
    }
    return a.gain - loss;
  }

  /** Polarisation mismatch loss (dB); rotDeg = extra roll between antennas (aircraft bank) */
  function polLoss(pa, pb, rotDeg, xpdDb) {
    const A = POLS[pa] || POLS.V, B = POLS[pb] || POLS.V;
    if (A.lin !== undefined && B.lin !== undefined) {
      const d = rad(A.lin - B.lin + (rotDeg || 0));
      return Math.min(-20 * L10(Math.max(Math.abs(Math.cos(d)), 1e-9)), xpdDb);
    }
    if (A.cp && B.cp) return A.cp === B.cp ? 0 : xpdDb;
    return 3.01; // linear ↔ circular
  }

  /* ---------------------------------------------- waveform profiles */
  // IEEE 802.11-2016 minimum-sensitivity tables (20 MHz, 800 ns GI) assume NF = 10 dB and
  // 5 dB implementation margin:  SNR_req = Sens − (−101 dBm + 10) − 5.
  // Spectral efficiency = PHY rate(20 MHz)/20 MHz → scales linearly with channel bandwidth.
  const OFDM_MCS = [
    { name: 'MCS0', mod: 'BPSK 1/2',   eff: 0.325, snr: 4 },
    { name: 'MCS1', mod: 'QPSK 1/2',   eff: 0.650, snr: 7 },
    { name: 'MCS2', mod: 'QPSK 3/4',   eff: 0.975, snr: 9 },
    { name: 'MCS3', mod: '16QAM 1/2',  eff: 1.300, snr: 12 },
    { name: 'MCS4', mod: '16QAM 3/4',  eff: 1.950, snr: 16 },
    { name: 'MCS5', mod: '64QAM 2/3',  eff: 2.600, snr: 20 },
    { name: 'MCS6', mod: '64QAM 3/4',  eff: 2.925, snr: 21 },
    { name: 'MCS7', mod: '64QAM 5/6',  eff: 3.250, snr: 22 },
    { name: 'MCS8', mod: '256QAM 3/4', eff: 3.900, snr: 27 },
    { name: 'MCS9', mod: '256QAM 5/6', eff: 4.333, snr: 29 }
  ];
  // Semtech SX1276: demodulator SNR limit per SF, CR 4/5
  const LORA_SF = [12, 11, 10, 9, 8, 7];
  const LORA_SNR = { 7: -7.5, 8: -10, 9: -12.5, 10: -15, 11: -17.5, 12: -20 };

  const PROFILES = {
    ofdm:   { label: 'OFDM / COFDM (802.11-style MCS)', bws: [1.25, 2.5, 3, 5, 10, 15, 20, 26, 40, 80], defBw: 20, mimo: true, fft: 64 },
    lora:   { label: 'LoRa CSS (Semtech SX127x)',       bws: [0.0625, 0.125, 0.25, 0.5], defBw: 0.125, mimo: false },
    custom: { label: 'Custom — datasheet sensitivity table', bws: null, defBw: 1, mimo: false }
  };

  /** Rate table sorted by ascending rate: [{name, mod, rate(bps/stream), snr(dB), impl(bool)}] */
  function rateTable(env, rxNf) {
    const bw = env.bwMHz * 1e6;
    if (env.profile === 'lora') {
      return LORA_SF.map(sf => ({
        name: 'SF' + sf, mod: 'LoRa CR4/5', rate: sf * (bw / Math.pow(2, sf)) * (4 / 5), snr: LORA_SNR[sf], useImpl: true
      }));
    }
    if (env.profile === 'custom') {
      const N = noiseFloorDbm(bw, rxNf);
      return (env.customTable || []).filter(r => r.rateMbps > 0 && isFinite(r.sensDbm))
        .sort((a, b) => a.rateMbps - b.rateMbps)
        .map((r, i) => ({ name: 'R' + i, mod: 'datasheet', rate: r.rateMbps * 1e6, snr: r.sensDbm - N, sens: r.sensDbm, useImpl: false }));
    }
    return OFDM_MCS.map(m => ({ name: m.name, mod: m.mod, rate: m.eff * bw, snr: m.snr, useImpl: true }));
  }

  function pickMcs(table, sinrDb, impl, fade) {
    let best = -1;
    for (let k = 0; k < table.length; k++) if (sinrDb >= table[k].snr + (table[k].useImpl ? impl : 0) + fade) best = k;
    return best;
  }

  /* --------------------------------------------- unit / port helpers */
  function activePorts(u) { const n = clamp(u.numPorts | 0, 1, u.ports.length); return u.portMode === 'single' ? u.ports.slice(0, 1) : u.ports.slice(0, n); }
  function portPowerMw(u, n) {
    const P = dB2lin(u.txPowerDbm);
    if (u.portMode === 'single' || u.portMode === 'switched') return P;
    return u.powerSpec === 'total' ? P / n : P;
  }
  const isSumMode = m => m === 'diversity' || m === 'mimo';

  /* ------------------------------------------------- path profile */
  function pathProfile(D, h1, h2, fHz, k, obstacle, samples) {
    samples = samples || 160;
    const lam = C / fHz;
    let vMax = -Infinity, xV = D / 2, minClr = Infinity, xClr = D / 2;
    const test = (x, extra) => {
      const d2 = D - x; if (x <= 0 || d2 <= 0) return;
      const los = h1 + (h2 - h1) * x / D;
      const surf = earthBulge(x, d2, k) + extra;
      const h = surf - los;
      const v = h * Math.sqrt(2 / lam * (1 / x + 1 / d2));
      const F1 = fresnelRadius(x, d2, fHz);
      const clr = (los - surf) / F1;
      if (v > vMax) { vMax = v; xV = x; }
      if (clr < minClr) { minClr = clr; xClr = x; }
    };
    for (let i = 1; i < samples; i++) test(D * i / samples, 0);
    if (obstacle && obstacle.enabled && obstacle.distKm * 1000 < D) test(obstacle.distKm * 1000, +obstacle.heightM || 0);
    return { vMax, xV, diffLoss: knifeEdgeLoss(vMax), minClr, xClr };
  }

  /* ================================================ core link solver */
  /**
   * tx, rx : unit objects (role 'air' | 'ground')
   * env    : environment / waveform settings
   * D      : horizontal ground distance (m)
   */
  function computeLink(tx, rx, env, D, opt) {
    opt = opt || {};
    D = Math.max(D, 1);
    const fMHz = env.freqMHz, fHz = fMHz * 1e6, fGHz = fMHz / 1000, bwHz = env.bwMHz * 1e6, k = env.kFactor || 4 / 3;
    const gnd = tx.role === 'ground' ? tx : rx, air = tx.role === 'air' ? tx : rx;
    const h1 = Math.max(+gnd.height || 0, 0.1), h2 = Math.max(+air.height || 0, 0.1);
    // straight-line (chord) distance between the antennas over a spherical Earth of true radius:
    // s² = (h2 − h1)² + 4 (R+h1)(R+h2) sin²(θ/2), θ = D / R  (law of cosines, numerically stable form)
    const th = D / R_EARTH, slant = Math.sqrt((h2 - h1) * (h2 - h1) + 4 * (R_EARTH + h1) * (R_EARTH + h2) * Math.pow(Math.sin(th / 2), 2));
    const curv = D / (2 * k * R_EARTH);
    const elG = deg(Math.atan((h2 - h1) / D - curv));
    const elA = deg(Math.atan((h1 - h2) / D - curv));
    const elTx = tx === gnd ? elG : elA, elRx = rx === gnd ? elG : elA;

    // ---- propagation
    const fspl = fsplDb(slant, fHz);
    const prof = pathProfile(D, h1, h2, fHz, k, env.obstacle, opt.samples);
    let diff = env.model === 'fspl' ? 0 : prof.diffLoss;
    let twoRay = 0;
    const dc = 4 * Math.PI * h1 * h2 / (C / fHz);
    if (env.model === 'tworay' && slant > dc) twoRay = (40 * L10(slant) - 20 * L10(h1) - 20 * L10(h2)) - fspl;
    const gas = gasAttenDbPerKm(fGHz) * slant / 1000;
    const rain = rainAttenDb(fGHz, env.rainRate, slant / 1000);
    const misc = +env.miscLoss || 0;
    const pathLoss = fspl + diff + twoRay + gas + rain + misc;
    const horizon = radioHorizon(h1, k) + radioHorizon(h2, k);

    // ---- ports
    const tP = activePorts(tx), rP = activePorts(rx);
    const pmw = portPowerMw(tx, tP.length);
    const gt = tP.map(p => antennaGain(p, elTx));
    const gr = rP.map(p => antennaGain(p, elRx));
    const ct = tP.map(p => cableLoss(p, fMHz).totalDb);
    const cr = rP.map(p => cableLoss(p, fMHz).totalDb);
    const bank = air.moving ? (+air.bank || 0) : 0;
    const xpd = env.xpd || 20;
    const S = [], PLF = [];
    for (let i = 0; i < tP.length; i++) {
      S.push([]); PLF.push([]);
      for (let j = 0; j < rP.length; j++) {
        const plf = polLoss(tP[i].pol, rP[j].pol, bank, xpd);
        PLF[i].push(plf);
        S[i].push(pmw * dB2lin(gt[i] - ct[i] + gr[j] - cr[j] - plf - pathLoss));
      }
    }
    const txSum = isSumMode(tx.portMode), rxSum = isSumMode(rx.portMode);
    const nt = tP.length, nr = rP.length;
    let Seff;
    if (txSum && rxSum) { Seff = 0; for (const r of S) for (const v of r) Seff += v; }
    else if (txSum) { Seff = 0; for (let j = 0; j < nr; j++) { let s = 0; for (let i = 0; i < nt; i++) s += S[i][j]; Seff = Math.max(Seff, s); } }
    else if (rxSum) { Seff = 0; for (let i = 0; i < nt; i++) Seff = Math.max(Seff, S[i].reduce((a, b) => a + b, 0)); }
    else { Seff = 0; for (const r of S) for (const v of r) Seff = Math.max(Seff, v); }

    // received power at best single RX port (what a power meter would see)
    let prxBest = 0;
    for (let j = 0; j < nr; j++) {
      let s = 0; for (let i = 0; i < nt; i++) s = txSum ? s + S[i][j] : Math.max(s, S[i][j]);
      prxBest = Math.max(prxBest, s);
    }
    // EIRP toward peer (all active TX ports)
    let eirpLin = 0;
    for (let i = 0; i < nt; i++) {
      const e = pmw * dB2lin(gt[i] - ct[i]);
      eirpLin = txSum ? eirpLin + e : Math.max(eirpLin, e);
    }
    const peakEirp = lin2dB(Math.max(...tP.map((p, i) => pmw * dB2lin(p.gain - ct[i]))));

    // ---- noise / impairments
    const noiseDbm = noiseFloorDbm(bwHz, rx.nf);
    const N = dB2lin(noiseDbm);
    const vRel = (+air.moving ? (+air.speed || 0) : 0) + (+gnd.moving ? (+gnd.speed || 0) : 0);
    const doppler = vRel * fHz / C;
    let iciSir = Infinity, scs = null;
    if (env.profile === 'ofdm') {
      scs = bwHz / (PROFILES.ofdm.fft);
      const eps = doppler / scs;
      iciSir = eps > 0 ? -10 * L10((Math.PI * eps) ** 2 / 3) : Infinity;
    }
    const capLin = isFinite(iciSir) ? dB2lin(iciSir) : Infinity;
    const withCap = snrLin => 1 / (1 / snrLin + (isFinite(capLin) ? 1 / capLin : 0));
    const snrDiv = lin2dB(Seff / N);
    const sinrDiv = lin2dB(withCap(Seff / N));

    const table = rateTable(env, rx.nf);
    const impl = +env.implMargin || 0, fade = +env.fadeMargin || 0;
    const mac = clamp(+env.macEff || 1, 0.05, 1);

    // diversity / single-stream
    const kDiv = pickMcs(table, sinrDiv, impl, fade);
    const kDivNoFade = pickMcs(table, sinrDiv, impl, 0);
    const phyDiv = kDiv >= 0 ? table[kDiv].rate : 0;

    // spatial multiplexing
    let sm = null;
    const Ns = Math.min(nt, nr);
    if (PROFILES[env.profile].mimo && tx.portMode === 'mimo' && rx.portMode === 'mimo' && Ns >= 2) {
      const sinr = [];
      for (let s = 0; s < Ns; s++) {
        const sig = S[s][s];
        let I = 0;
        if (!env.richScatter) for (let m = 0; m < Ns; m++) if (m !== s) I += S[m][s];
        sinr.push(lin2dB(withCap(sig / (N + I))));
      }
      const minS = Math.min(...sinr);
      const kSm = pickMcs(table, minS, impl, fade);
      sm = { Ns, sinr, minSinr: minS, k: kSm, phy: kSm >= 0 ? table[kSm].rate * Ns : 0 };
    }
    const useSm = sm && sm.phy > phyDiv;
    const phy = useSm ? sm.phy : phyDiv;
    const kSel = useSm ? sm.k : kDiv;
    const sinrSel = useSm ? sm.minSinr : sinrDiv;
    const streams = useSm ? sm.Ns : 1;
    const reqMin = table.length ? table[0].snr + (table[0].useImpl ? impl : 0) : 0;
    const margin = sinrDiv - reqMin;            // margin above lowest-rate mode (dB)
    const shannon = streams * bwHz * Math.log2(1 + dB2lin(sinrSel));

    let status = 'ok';
    if (margin < 0) status = 'down'; else if (margin < fade) status = 'marginal';

    return {
      D, slant, h1, h2, elG, elA, elTx, elRx,
      fspl, diff, twoRay, gas, rain, misc, pathLoss, dc, horizon, beyondHorizon: D > horizon,
      clearance: prof.minClr, clearanceX: prof.xClr, vMax: prof.vMax,
      ports: { nt, nr, pmwDbm: lin2dB(pmw), gt, gr, ct, cr, PLF },
      eirp: lin2dB(eirpLin), peakEirp, prx: lin2dB(prxBest), seff: lin2dB(Seff),
      noiseDbm, snrDiv, sinrDiv, iciSir, doppler, scs, vRel,
      table, kDiv, kDivNoFade, sm, useSm, kSel, sinrSel, streams,
      phy, net: phy * mac, shannon, margin, status,
      mcsName: kSel >= 0 ? table[kSel].name + ' · ' + table[kSel].mod : 'NO LINK'
    };
  }

  /* ------------------------------------------------- distance sweeps */
  function distanceGrid(maxM, n) {
    const out = []; const lo = Math.log(20), hi = Math.log(Math.max(maxM, 100));
    for (let i = 0; i < n; i++) out.push(Math.exp(lo + (hi - lo) * i / (n - 1)));
    return out;
  }
  function sweep(tx, rx, env, maxM, n) {
    return distanceGrid(maxM, n || 240).map(d => computeLink(tx, rx, env, d, { samples: 60 }));
  }

  /** furthest distance (m) where predicate(link) holds — scan + bisection refine */
  function maxRange(tx, rx, env, maxM, pred) {
    const g = distanceGrid(maxM, 260);
    let last = -1;
    for (let i = 0; i < g.length; i++) if (pred(computeLink(tx, rx, env, g[i], { samples: 50 }))) last = i;
    if (last < 0) return 0;
    if (last === g.length - 1) return g[last];
    let a = g[last], b = g[last + 1];
    for (let it = 0; it < 22; it++) { const m = (a + b) / 2; if (pred(computeLink(tx, rx, env, m, { samples: 80 }))) a = m; else b = m; }
    return a;
  }

  /** Range table per rate step: diversity (1 stream) and SM (Ns streams) */
  function rangeTable(tx, rx, env, maxM) {
    const ref = computeLink(tx, rx, env, 1000);
    const impl = +env.implMargin || 0, fade = +env.fadeMargin || 0, mac = clamp(+env.macEff || 1, 0.05, 1);
    return ref.table.map((row, k) => {
      const need = row.snr + (row.useImpl ? impl : 0) + fade;
      const rDiv = maxRange(tx, rx, env, maxM, L => L.sinrDiv >= need && !L.beyondHorizon);
      let rSm = null;
      if (ref.sm) rSm = maxRange(tx, rx, env, maxM, L => L.sm && L.sm.minSinr >= need && !L.beyondHorizon);
      return { k, name: row.name, mod: row.mod, phy: row.rate, net: row.rate * mac, need, rDiv, rSm, Ns: ref.sm ? ref.sm.Ns : 1 };
    });
  }

  /* ------------------------------------------- required TX power solve */
  function cloneUnit(u, patch) { return Object.assign({}, u, patch, { ports: u.ports.map(p => Object.assign({}, p)) }); }
  /** min TX power setting (dBm, as per unit.powerSpec) so that net throughput ≥ targetBps at D */
  function requiredPower(tx, rx, env, D, targetBps, lo, hi) {
    lo = lo === undefined ? -30 : lo; hi = hi === undefined ? 60 : hi;
    const ok = P => computeLink(cloneUnit(tx, { txPowerDbm: P }), rx, env, D).net >= targetBps;
    if (!ok(hi)) return { feasible: false };
    if (ok(lo)) return { feasible: true, dbm: lo, link: computeLink(cloneUnit(tx, { txPowerDbm: lo }), rx, env, D), atFloor: true };
    let a = lo, b = hi;
    for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (ok(m)) b = m; else a = m; }
    return { feasible: true, dbm: b, link: computeLink(cloneUnit(tx, { txPowerDbm: b }), rx, env, D) };
  }

  /* ------------------------------------------------- self-test */
  // Reference values from ITU-R P.525/P.526/P.838-3, Semtech SX1276 datasheet, IEEE 802.11, Times Microwave
  function selfTest() {
    const out = [];
    const near = (name, got, exp, tol) => out.push({ name, got, exp, tol, ok: Math.abs(got - exp) <= tol });
    // FSPL (ITU-R P.525): 32.45 + 20log f(MHz) + 20log d(km)
    near('FSPL 2.4 GHz @ 1 km', fsplDb(1000, 2.4e9), 100.05, 0.02);
    near('FSPL 915 MHz @ 10 km', fsplDb(10000, 915e6), 111.68, 0.02);
    near('FSPL 5.8 GHz @ 20 km', fsplDb(20000, 5.8e9), 133.74, 0.02);
    // Thermal noise
    near('Noise floor 20 MHz, NF 0', noiseFloorDbm(20e6, 0), -100.97, 0.02);
    near('Noise floor 125 kHz, NF 6', noiseFloorDbm(125e3, 6), -117.01, 0.02);
    // Fresnel: r = 17.32·sqrt(d1·d2/(f·d)) (km, GHz → m)
    near('1st Fresnel radius 2.4 GHz mid of 1 km', fresnelRadius(500, 500, 2.4e9), 17.32 * Math.sqrt(0.25 / 2.4), 0.01);
    // Radio horizon 4/3 earth: 4.12·sqrt(h) km
    near('Radio horizon h=100 m (k=4/3) [km]', radioHorizon(100, 4 / 3) / 1000, 41.2, 0.1);
    // Earth bulge mid-path 10 km, k=4/3 : d1·d2/(12.74·k) m (km)
    near('Earth bulge mid 10 km (k=4/3) [m]', earthBulge(5000, 5000, 4 / 3), 25 / (12.74 * 4 / 3), 0.02);
    // Knife edge (ITU-R P.526): J(0) = 6.03 dB, J(1) ≈ 13.9 dB (exact Fresnel ≈ 13.9)
    near('Knife-edge J(0)', knifeEdgeLoss(0), 6.03, 0.05);
    near('Knife-edge J(1)', knifeEdgeLoss(1), 13.9, 0.2);
    // LoRa SF12/125k NF 6 → datasheet -137 dBm
    near('LoRa SF12 BW125 sensitivity (NF 6) [dBm]', noiseFloorDbm(125e3, 6) + LORA_SNR[12], -137, 0.2);
    const lora = rateTable({ profile: 'lora', bwMHz: 0.125 }, 6);
    near('LoRa SF7/125k CR4/5 bit rate [bps]', lora.find(r => r.name === 'SF7').rate, 5468.75, 0.5);
    // 802.11 MCS0 at 20 MHz = 6.5 Mbps; sensitivity with NF10+IM5 → -82 dBm
    const of = rateTable({ profile: 'ofdm', bwMHz: 20 }, 10);
    near('OFDM MCS0 @20 MHz PHY rate [Mbps]', of[0].rate / 1e6, 6.5, 0.01);
    near('OFDM MCS7 @20 MHz implied sens. (NF10,IM5) [dBm]', noiseFloorDbm(20e6, 10) + of[7].snr + 5, -64, 0.1);
    // Dipole: 0 dB at horizon, -3 dB beamwidth 78°
    const dp = { gain: 2.15, pattern: 'dipole', hpbwAz: 360, sla: 40 };
    near('Beam from gain: 8 dBi patch → θ≈64° (Stutzman 26000/θ²)', beamFromGain({ gain: 8, hpbwAz: 70, hpbwEl: 70 }).hpbwEl, 64.2, 0.2);
    near('Beam from gain: 8 dBi omni → θel≈16° (101/G)', beamFromGain({ gain: 8, hpbwAz: 360, hpbwEl: 30 }).hpbwEl, 16.0, 0.1);
    near('Dipole gain at 0° el', antennaGain(dp, 0), 2.15, 0.001);
    near('Dipole gain at 39° el (half HPBW) ', antennaGain(dp, 39), 2.15 - 3, 0.1);
    // Polarisation
    near('Pol loss V↔RHCP', polLoss('V', 'RHCP', 0, 20), 3.01, 0.01);
    near('Pol loss V↔V with 45° bank', polLoss('V', 'V', 45, 20), 3.01, 0.01);
    // Cable: LMR-400 @ 2400 MHz ≈ 6.6 dB/100 ft → 0.217 dB/m
    near('LMR-400 loss 10 m @ 2400 MHz [dB]', cableLoss({ cableType: 'LMR-400', cableLenM: 10 }, 2400).totalDb, 2.19, 0.06);
    near('LMR-240 loss 1 m @ 900 MHz [dB]', cableLoss({ cableType: 'LMR-240', cableLenM: 1 }, 900).totalDb, 7.6 / 30.48, 0.005);
    // Rain: P.838 @ 10 GHz, 50 mm/h → k·R^α (H) ≈ 0.01217·50^1.2571 = 1.67 dB/km
    near('Rain specific atten 10 GHz 50 mm/h [dB/km]', rainAttenDb(10, 50, 0.001) / 0.001, 1.67, 0.03);
    // Full link sanity: isotropic, no losses → Prx = Ptx - FSPL
    const iso = { type: 'custom', gain: 0, hpbwAz: 360, hpbwEl: 360, sla: 0, pol: 'V', pattern: 'gauss', cableType: 'none' };
    const u = (role, h) => ({ role, height: h, txPowerDbm: 20, powerSpec: 'total', nf: 5, numPorts: 1, portMode: 'single', moving: false, ports: [Object.assign({}, iso)] });
    const env = { freqMHz: 2400, bwMHz: 20, profile: 'ofdm', model: 'fspl', kFactor: 4 / 3, rainRate: 0, miscLoss: 0, fadeMargin: 0, implMargin: 0, macEff: 1, xpd: 20 };
    const L = computeLink(u('air', 100), u('ground', 100), env, 1000);
    near('End-to-end Prx (20 dBm, 0 dBi, 1 km, 2.4 GHz)', L.prx, 20 - 100.05 - L.gas, 0.05);
    // MRC: 2 identical RX branches → +3.01 dB SNR
    const r2 = u('ground', 100); r2.numPorts = 2; r2.portMode = 'diversity'; r2.ports = [Object.assign({}, iso), Object.assign({}, iso)];
    const L2 = computeLink(u('air', 100), r2, env, 1000);
    near('2-branch MRC array gain [dB]', L2.snrDiv - L.snrDiv, 3.01, 0.01);
    return out;
  }

  const RF = {
    C, R_EARTH, KT0_DBM_HZ, dB2lin, lin2dB, deg, rad,
    fsplDb, noiseFloorDbm, fresnelRadius, earthBulge, radioHorizon, knifeEdgeLoss,
    gasAttenDbPerKm, rainCoeffs, rainAttenDb, CABLES, cableLoss, ANTENNAS, POLS, antennaGain, beamFromGain, polLoss,
    OFDM_MCS, LORA_SNR, PROFILES, rateTable, pickMcs, pathProfile, computeLink, sweep, maxRange,
    rangeTable, requiredPower, cloneUnit, activePorts, distanceGrid, selfTest
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = RF; else global.RF = RF;
})(typeof window !== 'undefined' ? window : globalThis);
