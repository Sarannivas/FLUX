/* app.js — F.L.U.X (Frequency & Link Utility eXplorer) UI */
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const f1 = v => isFinite(v) ? v.toFixed(1) : '—';
  const f2 = v => isFinite(v) ? v.toFixed(2) : '—';
  const sgn = v => (v >= 0 ? '+' : '') + f1(v);
  const fmtKm = m => fmtKmBase(m);
  const fmtKmBase = m => !isFinite(m) ? '—' : (m < 100 ? m.toFixed(1) : Math.round(m).toLocaleString('en-US')) + ' m';
  const fmtM1 = m => !isFinite(m) ? '—' : m.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' m';
  const fmtRate = bps => !isFinite(bps) || bps <= 0 ? '0' : bps >= 1e6 ? (bps / 1e6).toFixed(bps >= 1e8 ? 0 : 2) + ' Mbps' : bps >= 1e3 ? (bps / 1e3).toFixed(2) + ' kbps' : bps.toFixed(0) + ' bps';
  const fmtPw = dbm => { const mw = Math.pow(10, dbm / 10); return mw >= 1000 ? (mw / 1000).toFixed(mw >= 10000 ? 1 : 2) + ' W' : mw >= 1 ? mw.toFixed(mw >= 100 ? 0 : 1) + ' mW' : (mw * 1000).toFixed(1) + ' µW'; };

  /* ======================================================= defaults */
  const BANDS = [
    { id: '433', label: '433 MHz SRD (433.05–434.79)', c: 433.92 },
    { id: '866', label: '865 MHz India licence-exempt (865–867)', c: 866 },
    { id: '868', label: '868 MHz SRD EU (863–870)', c: 868 },
    { id: '915', label: '915 MHz ISM US (902–928)', c: 915 },
    { id: '1370', label: '1.37 GHz L-band (1350–1390)', c: 1370 },
    { id: '1440', label: '1.44 GHz L-band (1427–1470)', c: 1445 },
    { id: '2245', label: '2.2 GHz S-band telemetry (2200–2290)', c: 2245 },
    { id: '2442', label: '2.4 GHz ISM (2400–2483.5)', c: 2442 },
    { id: '5787', label: '5.8 GHz ISM (5725–5850)', c: 5787 },
    { id: 'custom', label: 'Custom frequency', c: null }
  ];
  const MODE_DESC = {
    single: 'Only RF port 1 is used. Full TX power on that one port.',
    switched: 'Switched / selection diversity: one RF port active at a time. The radio uses the best antenna toward the peer. Full TX power on the active port (no split); RX takes the strongest branch.',
    diversity: 'All ports active at the same time, carrying the same stream: TX diversity (STBC/CDD) plus RX maximal-ratio combining (SNRs add). If power is spec’d as TOTAL it is split across the ports.',
    mimo: 'All ports active, adaptive MIMO: spatial multiplexing (N streams, N× throughput) when the channel can carry it, otherwise automatic fall-back to diversity. Needs MIMO at both ends. Co-polarised LOS links are rank-1, so use V/H or ±45° antenna pairs.'
  };

  function mkPort(key, extra) {
    const a = RF.ANTENNAS[key];
    return Object.assign({
      antKey: key, gain: a.gain, hpbwAz: a.az, hpbwEl: a.el, sla: a.sla, pol: a.pol, pattern: a.pattern,
      aim: 'fixed', tilt: 0, pointErr: 2, azOff: 0,
      cableType: 'LMR-240', cableLenM: 0.3, connectors: 2, connLossDb: 0.1, cableDbPerM: 0.5
    }, extra || {});
  }
  function mkUnit(role, o) {
    return Object.assign({
      role, name: role === 'air' ? 'Air Unit' : 'Ground Station', fMin: 2400, fMax: 2483.5,
      txPowerDbm: 27, txUnit: 'dBm', powerSpec: 'total', nf: 6, numPorts: 2, portMode: 'mimo',
      moving: role === 'air', speed: 20, bank: 30, height: role === 'air' ? 120 : 3,
      ports: [mkPort('dipole'), mkPort('dipole'), mkPort('dipole'), mkPort('dipole')]
    }, o || {});
  }
  function defaultState() {
    return {
      env: {
        band: '2442', freqMHz: 2442, profile: 'ofdm', bwMHz: 20, macEff: 0.65, implMargin: 2, fadeMargin: 10,
        model: 'fspl_diff', kFactor: 4 / 3, rainRate: 0, miscLoss: 0, xpd: 20, richScatter: false,
        fresnelReq: 0.6, obstacle: { enabled: false, distKm: 1, heightM: 15 },
        customText: '0.5,-101\n1,-98\n2,-95\n4,-91\n8,-86\n12,-81',
        customTable: []
      },
      air: mkUnit('air', {
        name: 'Drone Air Unit', txPowerDbm: 27, ports: [mkPort('dipole', { cableType: 'RG-316', cableLenM: 0.25 }), mkPort('dipole', { cableType: 'RG-316', cableLenM: 0.25 }), mkPort('dipole'), mkPort('dipole')]
      }),
      ground: mkUnit('ground', {
        name: 'Ground Control Station', txPowerDbm: 30, nf: 6, moving: false, speed: 0,
        ports: [mkPort('collinear8', { cableType: 'LMR-400', cableLenM: 3 }), mkPort('collinear8', { cableType: 'LMR-400', cableLenM: 3 }), mkPort('collinear8'), mkPort('collinear8')]
      }),
      ui: { distKm: 5, tab: 'analysis', req: { T: 10, Tu: 1e6, D: 15, F: 10, dir: 'both' }, mapDir: 'dn', collapsed: {}, expert: false, nerd: false }
    };
  }

  const PRESETS = {
    'mimo24': { label: '2.4 GHz 2×2 MIMO COFDM · multirotor video + telemetry', make: defaultState },
    'lora915': {
      label: '915 MHz LoRa telemetry · fixed-wing', make: () => {
        const s = defaultState();
        Object.assign(s.env, { band: '915', freqMHz: 915, profile: 'lora', bwMHz: 0.125, macEff: 0.8, implMargin: 1, fadeMargin: 10 });
        s.air = mkUnit('air', { name: 'FW LoRa Air', fMin: 902, fMax: 928, txPowerDbm: 20, nf: 6, numPorts: 1, portMode: 'single', speed: 25, height: 300, bank: 35,
          ports: [mkPort('dipole', { cableType: 'RG-316', cableLenM: 0.2 }), mkPort('dipole'), mkPort('dipole'), mkPort('dipole')] });
        s.ground = mkUnit('ground', { name: 'LoRa GCS', fMin: 902, fMax: 928, txPowerDbm: 20, nf: 6, numPorts: 1, portMode: 'single', moving: false, height: 4,
          ports: [mkPort('collinear5', { cableType: 'LMR-240', cableLenM: 2 }), mkPort('collinear5'), mkPort('collinear5'), mkPort('collinear5')] });
        s.ui.distKm = 30; s.ui.req = { T: 1, Tu: 1e3, D: 40, F: 10, dir: 'both' };
        return s;
      }
    },
    'lband': {
      label: '1.37 GHz long range · tracking helical GCS', make: () => {
        const s = defaultState();
        Object.assign(s.env, { band: '1370', freqMHz: 1370, bwMHz: 5 });
        s.air = mkUnit('air', { name: 'L-band Air Radio', fMin: 1350, fMax: 1390, txPowerDbm: 33, powerSpec: 'total', nf: 5, numPorts: 2, portMode: 'mimo', speed: 30, height: 500, bank: 30,
          ports: [mkPort('dipole', { cableType: 'LMR-100A', cableLenM: 0.4 }), mkPort('dipole', { cableType: 'LMR-100A', cableLenM: 0.4 }), mkPort('dipole'), mkPort('dipole')] });
        s.ground = mkUnit('ground', { name: 'Tracking GCS', fMin: 1350, fMax: 1390, txPowerDbm: 33, nf: 4, numPorts: 2, portMode: 'mimo', moving: false, height: 6,
          ports: [mkPort('helical', { aim: 'track', pointErr: 3, cableType: 'LMR-400', cableLenM: 5 }), mkPort('collinear8', { cableType: 'LMR-400', cableLenM: 5 }), mkPort('helical'), mkPort('helical')] });
        s.ui.distKm = 40; s.ui.req = { T: 8, Tu: 1e6, D: 60, F: 10, dir: 'both' };
        return s;
      }
    },
    'ptp58': {
      label: '5.8 GHz static PTP relay · cross-pol 2×2 panels', make: () => {
        const s = defaultState();
        Object.assign(s.env, { band: '5787', freqMHz: 5787, bwMHz: 20, rainRate: 25 });
        const p = pol => mkPort('panel18', { pol, cableType: 'LMR-400', cableLenM: 1.5 });
        s.air = mkUnit('air', { name: 'Remote Relay (tower)', fMin: 5725, fMax: 5850, txPowerDbm: 24, powerSpec: 'perPort', nf: 6, portMode: 'mimo', moving: false, speed: 0, height: 30, ports: [p('V'), p('H'), p('V'), p('H')] });
        s.ground = mkUnit('ground', { name: 'Base Station (tower)', fMin: 5725, fMax: 5850, txPowerDbm: 24, powerSpec: 'perPort', nf: 6, portMode: 'mimo', moving: false, height: 25, ports: [p('V'), p('H'), p('V'), p('H')] });
        s.ui.distKm = 12; s.ui.req = { T: 80, Tu: 1e6, D: 20, F: 10, dir: 'both' };
        return s;
      }
    },
    'custom': {
      label: 'Custom radio from datasheet sensitivity table', make: () => {
        const s = defaultState();
        Object.assign(s.env, { band: '915', freqMHz: 915, profile: 'custom', bwMHz: 0.25, macEff: 0.75, customText: '0.064,-121\n0.125,-117\n0.25,-112' });
        s.air.fMin = s.ground.fMin = 902; s.air.fMax = s.ground.fMax = 928;
        s.air.numPorts = s.ground.numPorts = 1; s.air.portMode = s.ground.portMode = 'single';
        s.air.txPowerDbm = 30; s.ground.txPowerDbm = 30; s.ground.ports[0] = mkPort('collinear5', { cableType: 'LMR-400', cableLenM: 5 });
        s.ui.distKm = 20; s.ui.req = { T: 64, Tu: 1e3, D: 40, F: 10, dir: 'both' };
        return s;
      }
    }
  };

  /* ======================================================= state */
  let S;
  function loadState() {
    try { if (location.hash.length > 3) { const j = JSON.parse(decodeURIComponent(escape(atob(location.hash.slice(1))))); return migrate(j); } } catch (e) { }
    try { const j = JSON.parse(localStorage.getItem('linkforge')); if (j) return migrate(j); } catch (e) { }
    return defaultState();
  }
  function migrate(j) {
    const d = defaultState();
    const m = (a, b) => { for (const k in a) if (b[k] === undefined) b[k] = a[k]; else if (a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) m(a[k], b[k]); return b; };
    j = m(d, j);
    ['air', 'ground'].forEach(u => { while (j[u].ports.length < 4) j[u].ports.push(mkPort('dipole')); j[u].ports = j[u].ports.map(p => Object.assign(mkPort(p.antKey || 'custom'), p)); });
    return j;
  }
  function save() { try { localStorage.setItem('linkforge', JSON.stringify(S)); } catch (e) { } }
  function getP(path) { return path.split('.').reduce((o, k) => o == null ? o : o[k], S); }
  function setP(path, v) { const ks = path.split('.'); const last = ks.pop(); const o = ks.reduce((o, k) => o[k], S); o[last] = v; }
  function parseCustom() {
    S.env.customTable = (S.env.customText || '').split(/\n/).map(l => l.split(/[,;\s]+/).map(Number)).filter(a => a.length >= 2 && a[0] > 0 && isFinite(a[1]))
      .map(a => ({ rateMbps: a[0], sensDbm: a[1] }));
  }

  /* ======================================================= config UI */
  const v = p => { const x = p === 'env.macEffPct' ? +(S.env.macEff * 100).toFixed(1) : p === 'env.fresnelPct' ? +(FR() * 100).toFixed(1) : p === 'env.obstacle.distM' ? +(S.env.obstacle.distKm * 1000).toFixed(1) : getP(p); return x === undefined || x === null ? '' : (typeof x === 'number' ? +x.toFixed(6) : x); };

  /* ---------- plain-language help for every field (shown as ⓘ tooltips) */
  const TIPS = {
    'ui.expert': 'Simple shows only what you know about your hardware. Expert also shows the technical settings that normally keep standard values.',
    'env.band': 'Pick the radio band your module works in. It fills in the usual centre frequency for you.',
    'env.freqMHz': 'The exact frequency the link runs on, in MHz (e.g. 2442 = 2.442 GHz). Higher frequencies lose more signal over the same distance.',
    'env.profile': 'How the radio sends data. OFDM = Wi-Fi-style video/data radios. LoRa = long-range, low-speed telemetry. Custom = type in your radio’s own datasheet table.',
    'env.bwMHz': 'How wide the radio channel is. Wider = faster data but shorter range, because more noise comes in with it. Use the value set in your radio.',
    'env.customText': 'Copy the sensitivity table from your radio’s datasheet: one line per data rate, written as “rate in Mbps, sensitivity in dBm”.',
    'env.macEffPct': 'Not all air-time carries your data; part goes to headers, acknowledgements and gaps. 65 % is typical for Wi-Fi-type radios.',
    'env.fadeMargin': 'Extra signal kept in reserve for real-world dips (aircraft turning, reflections, interference). 10 dB is a common safe value; use 15–20 dB for critical links.',
    'env.implMargin': 'Real radios need a little more signal than theory says. 2 dB covers that gap.',
    'env.model': 'Which physics model is used for signal loss over distance. Leave on “Free space + diffraction” unless you are an RF specialist.',
    'env.kFactor': 'How much the atmosphere bends radio waves over the Earth’s curve. 4/3 is the standard average atmosphere.',
    'env.rainRate': 'How heavy the rain is, in mm per hour. Only matters above about 5 GHz. 0 = dry, 25 = heavy rain.',
    'env.miscLoss': 'Any other loss you want to add, e.g. trees, the aircraft body blocking the antenna, or a radome cover.',
    'env.xpd': 'How well two antennas at 90° polarisation keep their signals apart. 20 dB is typical.',
    'env.richScatter': 'Tick if the link has many reflections (city, indoors). Helps MIMO radios send two streams even with same-orientation antennas.',
    'env.obstacle.enabled': 'Tick to add a hill, building or tree line between the two units and see how much it blocks.',
    'env.obstacle.distKm': 'How far the obstacle is from the ground station, in km.',
    'env.obstacle.heightM': 'How tall the obstacle is above the ground, in metres.',
    'u.name': 'Any name you like for this radio. It only appears in the results and reports.',
    'u.fMin': 'The lowest frequency this radio module can work at (from its datasheet). Used to warn you if you pick a frequency it can’t do.',
    'u.fMax': 'The highest frequency this radio module can work at (from its datasheet).',
    'u.txPower': 'How much power the radio transmits, from its datasheet or settings. Choose dBm, mW or W. Example: 30 dBm = 1 W, 20 dBm = 100 mW.',
    'u.txUnit': 'Unit for the transmit power. dBm, mW and W are converted automatically.',
    'u.nf': 'How much noise the receiver adds itself. Lower is better. 6 dB is typical if the datasheet doesn’t say.',
    'u.numPorts': 'How many antenna connectors (RF ports) the radio has.',
    'u.portMode': 'How the ports are used: one port only, switching between ports, all ports sending the same data (more reliable), or MIMO (all ports sending different data for more speed).',
    'u.powerSpec': 'Does the datasheet power figure mean the whole radio (shared between ports) or each port on its own? If unsure, check the datasheet; “total” is the safer guess.',
    'u.moving': 'Static = fixed in place (tripod, mast, building). Moving = on a drone, plane or vehicle. Moving units get speed and tilt effects.',
    'u.height': 'Height of the antenna above the ground in metres. For the aircraft, its flying altitude. Higher antennas see further over the Earth’s curve and obstacles.',
    'u.speed': 'Top speed of the moving unit in metres per second (1 m/s = 3.6 km/h). Very high speeds can slightly reduce data rate.',
    'u.bank': 'How far the aircraft tilts when turning, in degrees. Tilting turns the antenna and can cost signal.',
    'p.antKey': 'The kind of antenna on this port. This sets its gain, beam shape and polarisation automatically. Your antenna isn’t listed? Pick the closest type (e.g. a patch) and type its real gain, or choose “Custom antenna”.',
    'p.shape': 'Omni = sends all around like a stick antenna. Directional = points one way like a patch, panel, Yagi or dish.',
    'p.gain': 'How much the antenna focuses signal in its best direction, in dBi (from its datasheet). Higher gain = more range but a narrower beam; the beam width is recalculated automatically when you change this.',
    'p.pol': 'The direction the radio wave “vibrates” (vertical, horizontal, slant or circular). Both ends should normally match.',
    'p.hpbwAz': 'How wide the antenna beam is left-to-right, in degrees. 360 = covers all directions (omni).',
    'p.hpbwEl': 'How wide the antenna beam is up-and-down, in degrees. Narrow beams can miss an aircraft that is high up or very close.',
    'p.aim': 'Fixed = the antenna stays pointed one way. Auto-tracking = a motorised mount keeps it pointed at the other unit.',
    'p.pointErr': 'How far off-target the tracker can be, in degrees.',
    'p.tilt': 'Angle the antenna is mounted at. 0 = straight out, positive = tilted up, −90 = pointing straight down.',
    'p.cableType': 'The coax cable between the radio and the antenna. Thicker cables (e.g. LMR-400) lose less signal than thin ones (e.g. RG-174). Choose “none” if the antenna screws straight onto the radio.',
    'p.cableLenM': 'Length of that cable in metres. Longer cable = more signal lost, so keep it as short as you can.',
    'p.cableDbPerM': 'Loss of your cable in dB per metre at this frequency, from the cable datasheet.',
    'p.connectors': 'Number of connectors and adapters on this cable run (usually 2: one at each end).',
    'p.connLossDb': 'Signal lost in each connector. 0.1 dB is typical for a good-quality connector.',
    'env.fresnelPct': 'How much of the first Fresnel zone (the “fat” radio beam between the antennas) must be free of ground and obstacles to count as clear line of sight. 60 % is the classic rule (ITU-R P.530); use 100 % for extra-safe planning.',
    'env.obstacle.distM': 'How far the obstacle is from the ground station, in metres.',
    'p.simpleAnt': 'Omni = covers every direction (whip, dipole, collinear). Helical = circular polarisation, narrow beam, needs pointing or tracking. Patch = flat panel with a medium (~70°) beam. Sector = wide (~90°) horizontal beam and narrow vertical beam, for a fixed ground station.',
    'distNum': 'Ground distance between the two units in metres. Drag the slider or type a value; all results update.',
    'rqT': 'The data speed you need after all overheads, e.g. 10 Mbps for HD video or 0.05 Mbps for telemetry.',
    'rqD': 'The farthest distance (along the ground) you need the link to work at, in metres.',
    'rqF': 'Extra signal to keep in reserve at that distance. 10 dB is a common safe value.',
    'rqDir': 'Which direction must reach the target speed: air → ground (e.g. video), ground → air (e.g. commands), or both.',
    'ccType': 'Pick a cable to see how much signal it loses.',
    'ccLen': 'Length of the cable in metres.',
    'ccF': 'Frequency in MHz. Cable loss gets bigger as frequency goes up.',
    /* results */
    'vT': 'The data speed you need, e.g. 10 Mbps for HD video or 0.1 Mbps for telemetry. Results are checked against it and fixes are suggested if it is not met. Same value as on the Required Power tab.',
    'v.target': 'The data speed you need, e.g. 10 Mbps for HD video or 0.1 Mbps for telemetry. Results are checked against it and fixes are suggested if it is not met. Same value as on the Required Power tab.',
    'exT': 'The data speed your mission needs (e.g. 10 Mbps for HD video, 0.05 Mbps for telemetry). The tab shows how far away you can expect to get it. Same value as on the other tabs.',
    'r.pwr': 'What this unit actually puts out. Output power = power per port × number of ports sending at once. EIRP adds the antenna gain and subtracts the cable loss, so it is what really travels toward the other unit and what legal limits usually refer to.',
    'x.dl': 'The furthest ground distance where the aircraft-to-ground direction still delivers the speed you need, with the safety margin kept.',
    'x.ul': 'The furthest ground distance where the ground-to-aircraft direction still delivers the speed you need, with the safety margin kept.',
    'x.both': 'The furthest distance where both directions deliver the speed you need. Use this as your planning range if you need the speed both ways.',
    'x.speed': 'Every data speed the radio can run, fastest first, with the distance up to which each one stays available. The highlighted row is the lowest step that still meets your needed speed.',
    'p.exp': 'Enter the speed you need and see how far away you can expect to get it, in each direction, and what to change if that is shorter than your mission distance.',
    'p.expchart': 'Speed the link delivers at each distance. The dashed line is the speed you need; where the curve drops below it is the end of your usable range. The vertical line is your mission distance.',
    'p.india': 'Shows whether your operating frequency is an ISM band (ITU Radio Regulations No. 5.138 / 5.150) and whether it is licence-exempt in India (NFAP-2025 Annexure-1 and the gazette notification), with a statement and references you can use as proof. ISM and licence-exempt are different things: 865–868 MHz is licence-exempt in India but is not an ISM band.',
    'p.range': 'Type any frequency range, e.g. your radio’s tuning range from its datasheet. It is split into ISM and non-ISM parts, with India’s licence status for each part.',
    'p.ism': 'The bands the ITU Radio Regulations designate for industrial, scientific and medical (ISM) applications. Radio services in these bands must accept interference from ISM equipment. ISM status alone does not make a band licence-free; that is decided by each country.',
    'r.verdict': 'One-line answer: does the link work at this distance, is it reliable, and does it meet your required speed?',
    'r.dl': 'How fast data flows from the aircraft to the ground (video, telemetry), after protocol overhead and with the safety margin kept. The rate step (MCS) the radio uses is shown below.',
    'r.ul': 'How fast data flows from the ground to the aircraft (control commands, uploads).',
    'r.margin': 'How much stronger the signal is than the weakest signal the radio can still use. It is your reserve against fades (turning, reflections, rain, antenna nulls). Below 0 dB there is no link; below your fade margin the link is unreliable.',
    'r.range': 'The furthest distance where both directions still work at the slowest data rate with the safety margin kept. Beyond this the link drops.',
    'r.trange': 'The furthest distance where your required speed is still available in both directions.',
    'p.diag': 'Automatic check of your configuration. Each item says what is wrong, why it matters and what to do. Fixes marked with → were re-calculated with that change applied, so you can see the effect before buying or changing anything.',
    'g.signal': 'How strong and how clean the received signal is. These numbers decide the data rate.',
    'g.path': 'What happens to the signal between the two antennas: distance, ground, Earth curve, weather and movement.',
    'g.tx': 'What each unit actually radiates toward the other.',
    'k.prxdn': 'Signal power arriving at the ground receiver. The radio needs at least its sensitivity (shown below) to decode the slowest rate. −50 dBm is strong, −90 dBm is weak.',
    'k.prxup': 'Signal power arriving at the air receiver. The radio needs at least its sensitivity to decode the slowest rate.',
    'k.sinr': 'Signal-to-noise ratio: how far the signal stands above the background noise. The higher it is, the faster the rate step the radio can use. Each step needs a minimum (see the range table).',
    'k.noise': 'The background radio noise every receiver hears. It is set by the channel width and the receiver noise figure; wider channels let in more noise.',
    'k.shannon': 'The theoretical maximum any radio could carry at this signal quality (Shannon’s law). Real radios reach about half to two-thirds of it, so it shows how much room there is to improve.',
    'k.fspl': 'Signal lost just by spreading out over distance in open sky. It grows by 6 dB each time the distance doubles and is higher at higher frequencies.',
    'k.pl': 'All losses between the antennas added together: spreading, ground or obstacle blockage (diffraction), atmosphere and rain.',
    'k.fresnel': 'How much of the space the signal needs around the straight line (the first Fresnel zone) is free of ground and obstacles. 60 % or more means full-strength line of sight.',
    'k.elev': 'The angle you look up from the ground station to see the aircraft. It matters for antennas with a narrow up-down beam.',
    'k.horizon': 'The furthest distance the two antennas can “see” each other over the Earth’s curve. Raising either antenna extends it.',
    'k.doppler': 'Frequency shift caused by movement. It is usually tiny; only very fast aircraft with narrow-subcarrier radios lose speed from it.',
    'k.eirp': 'Effective radiated power: TX power minus cable loss plus antenna gain, toward the other unit. This is the figure regulators limit.',
    'p.geo': 'Side view of the link: the straight line of sight, the Fresnel zone (the space the signal needs clear) and the Earth’s curve. Heights are exaggerated so you can see them.',
    'p.pow': 'Received signal versus distance. Where a curve crosses the sensitivity line the link stops; stay above the fade-margin line for a reliable link.',
    'p.thr': 'Data speed versus distance. Speed drops in steps as the signal weakens and the radio switches to slower, more robust rate steps.',
    'p.ledger': 'Every gain and loss from transmitter to receiver, step by step. This is the full calculation behind the results.',
    'p.range': 'For each data-rate step: the signal quality (SINR) it needs and how far it reaches in each direction. The highlighted row is the step in use now.',
    'p.req': 'Works backwards: from the speed and distance you need, it finds the lowest transmit power that achieves it with your antennas and cables.',
    'p.reqbw': 'The same calculation for every channel width. Narrow channels need less power but carry less data; use this to pick the best width for your target.',
    'p.reqd': 'How the needed transmit power grows with distance for your target speed. The flat lines are the powers you have set.',
    'p.rings': 'Top view around the ground station. Each ring is the maximum distance for one data-rate step.',
    'p.snr': 'Signal quality versus distance, against the minimum each rate step needs. Where the curve drops below a line, that step stops working.',
    'p.cable': 'How much signal each cable type loses per metre at different frequencies. Thicker cable loses less.',
    'p.cablecalc': 'Quick check of the loss for one cable at one length and frequency.',
    'p.antpat': 'How each antenna’s gain changes with the up-down angle toward the other unit.',
    'p.ports': 'Summary of each RF port: antenna gain, cable and connector loss at the operating frequency.',
    'rt.step': 'Modulation and coding step. Higher steps carry more bits per second but need a cleaner signal.',
    'rt.net': 'Usable speed of this step after protocol overhead (per stream).',
    'rt.sinr': 'Minimum signal quality this step needs, including your fade margin.',
    'rt.dl': 'How far this step reaches air → ground.',
    'rt.ul': 'How far this step reaches ground → air.',
    'rt.sm': 'Range when MIMO sends separate streams on each port (multiplied speed). Needs cross-polarised or well-separated antennas.',
    'q.applies': 'Whether this power figure is the radio’s total (shared between ports) or for each port, as set on the unit card.',
    'q.pp': 'Power actually delivered to each antenna port.',
    'q.eirp': 'Power radiated toward the other unit, after cable loss and antenna gain. Compare it with your local legal limit.',
    'q.step': 'The modulation and coding step the radio would use.',
    'q.net': 'Usable data speed / raw over-the-air bit rate.',
    'q.sinr': 'Signal quality, and how far above the slowest step it is.',
    'q.cfg': 'The power you set on the unit card, compared with what is needed.',
    /* ledger rows */
    'l.Rated TX power': 'The radio’s power setting, as entered.',
    'l.Active TX ports': 'How many antenna ports transmit at the same time in the chosen port mode.',
    'l.Power per port': 'Power reaching each active port. With a “total” rating it is split between ports (2 ports = −3 dB each).',
    'l.TX feed loss (cable+conn)': 'Signal lost in the cable and connectors between the transmitter and its antenna.',
    'l.TX antenna gain → peer': 'Transmit antenna gain in the direction of the other unit. It is lower than the peak if the other unit is off the beam.',
    'l.Combined EIRP → peer': 'Total effective power sent toward the other unit, all ports combined.',
    'l.Ground / slant distance': 'Distance along the ground / straight-line distance including the height difference.',
    'l.Free-space loss (P.525)': 'Signal lost just by spreading out over distance in open sky (ITU-R P.525).',
    'l.Diffraction (P.526)': 'Extra loss when the ground, the Earth’s curve or an obstacle cuts into the signal path (ITU-R P.526).',
    'l.Two-ray excess': 'Extra loss (or gain) from the ground reflection interfering with the direct signal.',
    'l.Gaseous absorption (P.676)': 'Loss from oxygen and water vapour in the air. Tiny below 10 GHz.',
    'l.Rain (P.838-3/P.530)': 'Loss from raindrops along the path. Only matters above about 5 GHz.',
    'l.Extra loss': 'The extra loss you entered (foliage, airframe, radome).',
    'l.Total path loss': 'All path losses added together.',
    'l.Polarisation loss (tx×rx)': 'Loss because the two antennas are not aligned the same way, including aircraft bank. Listed per port pair.',
    'l.RX antenna gain → peer': 'Receive antenna gain toward the other unit.',
    'l.RX feed loss': 'Cable and connector loss at the receiver.',
    'l.RX power (best port)': 'Strongest signal arriving at one receive port.',
    'l.Combined signal (after MRC)': 'Signal after the receiver combines all its antenna ports, which gives a stronger result.',
    'l.Noise floor kTB+NF': 'Background noise in the receiver: physics (kTB) plus the receiver’s own noise figure.',
    'l.SNR (diversity)': 'Signal-to-noise ratio after combining the ports.',
    'l.Doppler ICI SIR': 'Limit on signal quality caused by movement (Doppler). A dash means it is not relevant.',
    'l.MIMO stream SINR': 'Signal quality of each separate stream when MIMO sends two or more streams at once.',
    'l.Effective SINR': 'Final signal quality that decides the data rate.',
    'l.Selected rate step': 'The modulation and coding the radio can use at this signal quality. Faster steps need a stronger signal.',
    'l.Margin vs lowest rate': 'How far the signal is above the slowest step. Below 0 = no link; keep it above your fade margin.',
    'l.PHY rate': 'Raw over-the-air bit rate of the selected step, before protocol overhead.',
    'l.Net throughput': 'Usable data speed: PHY rate × protocol efficiency.',
    'l.Shannon capacity bound': 'Theoretical maximum at this signal quality (Shannon’s law).',
    'ccType': 'Pick a cable to see how much signal it loses.'
  };
  function tip(path) {
    const key = String(path).replace(/^(air|ground)\.ports\.\d+\./, 'p.').replace(/^(air|ground)\./, 'u.');
    const t = TIPS[key];
    return t ? `<i class="tip" tabindex="0" data-tip="${esc(t)}">i</i>` : '';
  }
  /* ---------- default value of every field (Expert shows it; an empty field falls back to it) */
  const DEF = defaultState();
  function defOf(p) {
    if (p === 'env.macEffPct') return DEF.env.macEff * 100;
    if (p === 'env.fresnelPct') return DEF.env.fresnelReq * 100;
    if (p === 'env.obstacle.distM') return DEF.env.obstacle.distKm * 1000;
    const m = p.match(/^(air|ground)\.ports\.(\d+)\.(\w+)$/);
    if (m) { const port = S[m[1]].ports[+m[2]]; const base = mkPort(port.antKey); if (!['antKey', 'gain', 'hpbwAz', 'hpbwEl', 'pol', 'sla', 'pattern'].includes(m[3])) return DEF[m[1]].ports[+m[2]][m[3]]; if ((m[3] === 'hpbwEl' || m[3] === 'hpbwAz') && Math.abs(port.gain - base.gain) > 1e-9) RF.beamFromGain(Object.assign(base, { gain: port.gain })); return base[m[3]]; }
    const x = p.split('.').reduce((o, k) => o == null ? o : o[k], DEF);
    return typeof x === 'object' ? undefined : x;
  }
  function setDefault(p) {
    const d = defOf(p); if (d === undefined) return;
    if (p === 'env.macEffPct') S.env.macEff = d / 100;
    else if (p === 'env.fresnelPct') S.env.fresnelReq = d / 100;
    else if (p === 'env.obstacle.distM') S.env.obstacle.distKm = d / 1000;
    else setP(p, d);
    if (/ports\.\d+\.gain$/.test(p)) RF.beamFromGain(getP(p.replace(/\.gain$/, '')));
    if (p === 'env.band') { const b = BANDS.find(x => x.id === S.env.band); if (b && b.c) S.env.freqMHz = b.c; }
    if (p === 'env.freqMHz') { const b = BANDS.find(x => x.c === S.env.freqMHz); S.env.band = b ? b.id : 'custom'; }
  }
  const sameVal = (a, b) => typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b)) : String(a) === String(b);
  const fmtDef = (d, opts) => { if (opts) { const o = opts.find(x => sameVal(typeof d === 'number' ? +x[0] : x[0], d)); if (o) return o[1]; } return typeof d === 'number' ? String(+d.toFixed(3)) : String(d); };
  function defChip(p, opts) {
    if (!S.ui.expert) return '';
    const d = defOf(p); if (d === undefined || d === null) return '';
    const cur = p.endsWith('.txPowerDbm') ? getP(p) : v(p), same = sameVal(typeof d === 'number' ? +cur : cur, d);
    return same ? '<span class="defc">default</span>' : `<span class="defc" data-def="${p}" title="Click to go back to the default value">↺ default ${esc(fmtDef(d, opts))}</span>`;
  }
  const ph = p => { const d = defOf(p); return d === undefined || typeof d !== 'number' ? '' : ` placeholder="default ${+d.toFixed(3)}"`; };
  const num = (p, label, o = {}) => `<div class="f${o.full ? ' full' : ''}"><label>${label}${tip(p)}${defChip(p)}</label><input type="number" data-k="${p}" value="${v(p)}"${ph(p)} step="${o.step || 'any'}"${o.min !== undefined ? ` min="${o.min}"` : ''}${o.max !== undefined ? ` max="${o.max}"` : ''}>${o.hint ? `<div class="hint">${o.hint}</div>` : ''}</div>`;
  const sel = (p, label, opts, o = {}) => `<div class="f${o.full ? ' full' : ''}"><label>${label}${tip(p)}${defChip(p, opts)}</label><select data-k="${p}"${o.struct ? ' data-struct="1"' : ''}>${opts.map(([val, t]) => `<option value="${esc(val)}"${String(getP(p)) === String(val) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>${o.hint ? `<div class="hint">${o.hint}</div>` : ''}</div>`;
  const seg = (p, opts, o = {}) => `<div class="seg"${o.cls ? ` class="${o.cls}"` : ''}>${opts.map(([val, t]) => `<button data-seg="${p}" data-v="${val}" class="${String(getP(p)) === String(val) ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  const chk = (p, label) => `<label class="chk"><input type="checkbox" data-k="${p}" data-struct="1"${getP(p) ? ' checked' : ''}>${label}${tip(p)}</label>`;
  function panel(id, cls, title, tag, body) {
    const col = S.ui.collapsed[id] ? ' collapsed' : '';
    return `<div class="panel ${cls}${col}" data-pid="${id}"><div class="ph"><h2>${title}</h2><span class="tag">${tag}</span><span class="chev">▾</span></div><div class="pb">${body}</div></div>`;
  }

  /* Simple mode hides parameters that have accepted standard values; Expert shows everything. */
  const STD = { macEff: 0.65, implMargin: 2, fadeMargin: 10, model: 'fspl_diff', kFactor: 4 / 3, rainRate: 0, miscLoss: 0, xpd: 20, richScatter: false, fresnelReq: 0.6, nf: 6, bank: 30, connectors: 2, connLossDb: 0.1 };
  const adv = h => S.ui.expert ? h : '';
  function restoreStd() {
    ['macEff', 'implMargin', 'fadeMargin', 'model', 'kFactor', 'rainRate', 'miscLoss', 'xpd', 'richScatter', 'fresnelReq'].forEach(k => S.env[k] = STD[k]);
    ['air', 'ground'].forEach(u => { S[u].nf = STD.nf; S[u].bank = STD.bank; S[u].ports.forEach(p => { p.connectors = STD.connectors; p.connLossDb = STD.connLossDb; }); });
    S.ui.req.F = STD.fadeMargin;
  }
  function modeBar() {
    const e = S.env, A = S.air, G = S.ground;
    const kNames = [[4 / 3, '4/3 (standard atmosphere)'], [1, '1.0'], [2 / 3, '2/3 (worst case)'], [1.5, '1.5'], [2, '2.0']];
    const kn = kNames.find(x => Math.abs(x[0] - e.kFactor) < 1e-6);
    const modelName = { fspl_diff: 'Free space + diffraction', tworay: 'Two-ray ground reflection', fspl: 'Free space only' }[e.model];
    const row = (t, val, std) => `<tr><td>${t}</td><td class="${std ? '' : 'chg'}">${val}${std ? '' : ' ✎'}</td></tr>`;
    const ports = [].concat(A.ports, G.ports);
    const connStd = ports.every(p => p.connectors === STD.connectors && p.connLossDb === STD.connLossDb);
    const list = !S.ui.expert ? `
      <details class="stdd"${S.ui.stdOpen ? " open" : ""}><summary>Standard values in use</summary>
      <table class="tbl std">
        ${row('Fade margin (safety reserve)', f1(e.fadeMargin) + ' dB', e.fadeMargin === STD.fadeMargin)}
        ${row('Protocol efficiency', Math.round(e.macEff * 100) + ' %', e.macEff === STD.macEff)}
        ${row('Implementation loss', f1(e.implMargin) + ' dB', e.implMargin === STD.implMargin)}
        ${row('Propagation model', modelName, e.model === STD.model)}
        ${row('Earth curvature (k-factor)', kn ? kn[1] : f2(e.kFactor), Math.abs(e.kFactor - STD.kFactor) < 1e-6)}
        ${row('Weather', e.rainRate ? e.rainRate + ' mm/h rain' : 'Clear (no rain)', !e.rainRate)}
        ${row('Extra losses', f1(e.miscLoss) + ' dB', !e.miscLoss)}
        ${row('Cross-pol isolation', f1(e.xpd) + ' dB', e.xpd === STD.xpd)}
        ${row('Receiver noise figure (air / gnd)', f1(A.nf) + ' / ' + f1(G.nf) + ' dB', A.nf === STD.nf && G.nf === STD.nf)}
        ${row('Connectors', connStd ? '2 per cable × 0.1 dB' : 'customised', connStd)}
        ${row('Fresnel clearance target', Math.round(FR() * 100) + ' % of zone 1', Math.abs(FR() - STD.fresnelReq) < 1e-9)}
        ${row('Terrain obstacle', e.obstacle.enabled ? e.obstacle.heightM + ' m high at ' + fmtKm(e.obstacle.distKm * 1000) : 'none (open terrain)', !e.obstacle.enabled)}
        ${row('Module frequency range', 'follows the selected band', true)}
        ${row('Power rating', A.powerSpec === 'total' && G.powerSpec === 'total' ? 'total for the radio' : 'per port', A.powerSpec === 'total' && G.powerSpec === 'total')}
        ${row('Cable + connector loss (air / gnd)', f1(feedLoss('air')) + ' / ' + f1(feedLoss('ground')) + ' dB', true)}
        ${row('Beam width · polarisation', 'from antenna type and gain', true)}
        ${row('Antenna mounting', 'fixed, level (no tilt)', true)}
        ${row('Ground unit', 'static', !G.moving)}
      </table>
      <div class="hint">These are widely used engineering defaults, so you normally don’t need to change them. A ✎ means the value was changed from the standard (by you or by the scenario preset). Switch to <b>EXPERT</b> to edit any of them.</div>
      <button class="btn" id="btnStd" style="margin-top:8px">↺ Restore standard values</button></details>`
      : '<div class="hint" style="margin-top:6px">Expert mode: every parameter is editable. Switch back to SIMPLE to hide the ones that normally keep their standard values.</div>';
    return `<div class="panel modebar${S.ui.collapsed.mode ? ' collapsed' : ''}" data-pid="mode"><div class="ph"><h2>SETUP MODE</h2><span class="tag">${S.ui.expert ? 'ALL PARAMETERS' : 'ESSENTIALS ONLY'}</span><span class="chev">▾</span></div><div class="pb">
      <label class="lbl">Setup mode${tip('ui.expert')}</label>${seg('ui.expert', [[false, '● Simple'], [true, '⚙ Expert']])}
      ${S.ui.expert ? '' : '<div class="hint" style="margin-top:6px">Simple mode asks only for: the common frequency, each unit’s power, the antennas and RF ports, and the flight altitude and speed. Everything else uses the standard values below.</div>'}
      ${list}</div></div>`;
  }

  function pwField(u, label) {
    const U = S[u];
    const pwVal = U.txUnit === 'dBm' ? +U.txPowerDbm.toFixed(2) : U.txUnit === 'mW' ? +Math.pow(10, U.txPowerDbm / 10).toFixed(2) : +(Math.pow(10, U.txPowerDbm / 10) / 1000).toFixed(4);
    return `<div class="f"><label>${label}${tip(u + '.txPower')}${defChip(u + '.txPowerDbm')}</label><div class="inrow"><input type="number" step="any" data-pw="${u}" value="${pwVal}"><select data-k="${u}.txUnit" data-struct="1">${['dBm', 'mW', 'W'].map(x => `<option${U.txUnit === x ? ' selected' : ''}>${x}</option>`).join('')}</select></div><div class="hint">= ${f1(U.txPowerDbm)} dBm · ${fmtPw(U.txPowerDbm)}</div></div>`;
  }
  const feedLoss = u => Math.max(0, ...RF.activePorts(S[u]).map(p => RF.cableLoss(p, S.env.freqMHz).totalDb));
  /** Simple mode: the frequency is common, so both modules are assumed to cover the selected band. */
  function syncModuleRange() {
    const f = S.env.freqMHz, b = BANDS.find(x => x.id === S.env.band), m = b && b.label.match(/\(([\d.]+)–([\d.]+)\)/);
    let lo = m ? +m[1] : Math.floor(f * 0.98), hi = m ? +m[2] : Math.ceil(f * 1.02);
    if (f < lo || f > hi) { lo = Math.floor(f * 0.98); hi = Math.ceil(f * 1.02); }
    ['air', 'ground'].forEach(u => { S[u].fMin = lo; S[u].fMax = hi; });
  }
  const SIMPLE_ANT = [['dipole', 'Omni'], ['helical', 'Helical (circular)'], ['patch', 'Patch'], ['sector', 'Sector']];
  const OMNI_KEYS = ['dipole', 'whip', 'blade', 'collinear5', 'collinear8', 'collinear12', 'clover'];
  function simpleAntSel(u, i) {
    const p = S[u].ports[i];
    let cur = p.antKey; if (OMNI_KEYS.includes(cur) || (cur === 'custom' && (p.hpbwAz || 360) >= 360)) cur = 'dipole';
    const opts = SIMPLE_ANT.slice(); if (!opts.some(o => o[0] === cur)) opts.push([cur, RF.ANTENNAS[cur].label + ' (set in Expert)']);
    return `<div class="f"><label>Port ${i + 1} antenna${tip(u + '.ports.' + i + '.simpleAnt')}</label><select data-ant="${u}.${i}">${opts.map(([k, t]) => `<option value="${k}"${k === cur ? ' selected' : ''}>${t}</option>`).join('')}</select></div>`;
  }
  function simpleUnit(u) {
    const U = S[u], nAct = U.portMode === 'single' ? 1 : U.numPorts;
    const perPort = U.portMode === 'single' || U.portMode === 'switched' ? U.txPowerDbm : U.powerSpec === 'total' ? U.txPowerDbm - 10 * Math.log10(nAct) : U.txPowerDbm;
    let rows = '';
    for (let i = 0; i < U.numPorts; i++) rows += `<div class="grid2 prow${i >= nAct ? ' idle' : ''}">${simpleAntSel(u, i)}${num(u + '.ports.' + i + '.gain', 'Gain <b>dBi</b>')}</div>`;
    return `<div class="sub ${u === 'air' ? 'air' : 'gnd'}"><h3><span>${u === 'air' ? '✈ AIR UNIT' : '⌂ GROUND UNIT'}</span><em>${nAct} port${nAct > 1 ? 's' : ''} sending · ${f1(perPort)} dBm each</em></h3>
      <div class="grid2">${sel(u + '.numPorts', 'RF ports', [[1, '1 port'], [2, '2 ports'], [3, '3 ports'], [4, '4 ports']], { struct: true })}
      ${U.numPorts > 1 ? sel(u + '.portMode', 'How the ports work', [['switched', 'Separately (one at a time)'], ['diversity', 'Simultaneously · same data'], ['mimo', 'Simultaneously · MIMO (more speed)'], ['single', 'Only port 1 used']], { struct: true }) : '<div></div>'}</div>
      ${rows}</div>`;
  }
  function renderSimple() {
    const e = S.env, prof = RF.PROFILES[e.profile];
    if (['air', 'ground'].some(u => e.freqMHz < S[u].fMin || e.freqMHz > S[u].fMax)) syncModuleRange();
    const bwOpts = prof.bws ? prof.bws.map(b => [b, b < 1 ? (b * 1000) + ' kHz' : b + ' MHz']) : null;
    if (bwOpts && !prof.bws.includes(+e.bwMHz)) bwOpts.unshift([e.bwMHz, e.bwMHz + ' MHz (custom)']);
    const freq = `<div class="grid2">
        ${sel('env.band', 'Band', BANDS.map(b => [b.id, b.label]), { full: true, struct: true })}
        ${num('env.freqMHz', 'Frequency <b>MHz</b>', { min: 30, max: 40000 })}
        ${sel('env.profile', 'Waveform / modem', Object.entries(RF.PROFILES).map(([k, p]) => [k, p.label]), { struct: true })}
        ${bwOpts ? sel('env.bwMHz', 'Channel bandwidth', bwOpts, { struct: true }) : num('env.bwMHz', 'Channel bandwidth <b>MHz</b>', { min: 0.001 })}
        ${e.profile === 'custom' ? `<div class="f full"><label>Datasheet table · <b>rate Mbps , sensitivity dBm</b> per line</label><textarea data-k="env.customText" data-struct="1">${esc(e.customText)}</textarea></div>` : ''}
      </div><div class="hint">Both units use this frequency and channel.</div>${rangeHtml(S.air.fMin, S.air.fMax, 'Band range')}${rangeHtml(e.freqMHz - e.bwMHz / 2, e.freqMHz + e.bwMHz / 2, 'Occupied channel')}`;
    const power = `<div class="grid2">${pwField('air', '✈ Air unit power')}${pwField('ground', '⌂ Ground unit power')}</div><div class="hint">The power written on each radio’s datasheet (for the whole radio).</div>`;
    const ants = simpleUnit('air') + simpleUnit('ground') + '<div class="hint" style="margin-top:8px">Gain is pre-filled for the type; type your antenna’s datasheet value. The beam width follows the gain.</div>';
    const fly = `<div class="grid2">
        ${num('air.height', 'Altitude above ground <b>m</b>', { min: 0 })}
        ${num('air.speed', 'Speed <b>m/s</b>', { min: 0, hint: f1(S.air.speed * 3.6) + ' km/h · 0 = hovering' })}
        ${num('ground.height', 'Ground antenna height <b>m</b>', { min: 0, hint: 'mast or tripod height' })}
      </div>`;
    $('#cfg').innerHTML = modeBar() +
      panel('sfreq', '', 'FREQUENCY', 'COMMON TO BOTH UNITS', freq) +
      panel('spow', '', 'TRANSMIT POWER', 'EACH UNIT', power) +
      panel('sant', '', 'ANTENNAS &amp; RF PORTS', 'TYPE · GAIN · PORT USE', ants) +
      panel('sfly', 'air', 'AIR UNIT FLIGHT', 'ALTITUDE · SPEED', fly);
  }

  function renderCfg() {
    if (!S.ui.expert) { renderSimple(); return; }
    const e = S.env, prof = RF.PROFILES[e.profile];
    const bwOpts = prof.bws ? prof.bws.map(b => [b, b < 1 ? (b * 1000) + ' kHz' : b + ' MHz']) : null;
    if (bwOpts && !prof.bws.includes(+e.bwMHz)) bwOpts.unshift([e.bwMHz, e.bwMHz + ' MHz (custom)']);
    let chan = `
      <div class="grid2">
        ${sel('env.band', 'Band preset', BANDS.map(b => [b.id, b.label]), { full: true, struct: true })}
        ${num('env.freqMHz', 'Operating frequency <b>MHz</b>', { min: 30, max: 40000 })}
        ${sel('env.profile', 'Waveform / modem', Object.entries(RF.PROFILES).map(([k, p]) => [k, p.label]), { struct: true })}
        ${bwOpts ? sel('env.bwMHz', 'Channel bandwidth', bwOpts, { struct: true }) : num('env.bwMHz', 'Channel bandwidth <b>MHz</b>', { min: 0.001 })}
        ${adv(num('env.bwMHz', 'or custom BW <b>MHz</b>', { min: 0.001 }))}
        ${e.profile === 'custom' ? `<div class="f full"><label>Datasheet table · <b>rate Mbps , sensitivity dBm</b> per line</label><textarea data-k="env.customText" data-struct="1">${esc(e.customText)}</textarea><div class="hint">Sensitivities are used as-is (they already include NF and implementation loss). The fade margin is added on top.</div></div>` : ''}
        ${adv(num('env.macEffPct', 'MAC / protocol efficiency <b>%</b>', { min: 5, max: 100, hint: 'net = PHY × eff. Wi-Fi-type ≈ 55–70 %' }))}
        ${adv(num('env.fadeMargin', 'Required fade margin <b>dB</b>', { min: 0, hint: 'UAV links: 10–20 dB recommended' }))}
        ${adv(e.profile !== 'custom' ? num('env.implMargin', 'Implementation loss <b>dB</b>', { min: 0, hint: 'Extra over the theoretical SNR' }) : '')}
      </div>${rangeHtml(e.freqMHz - e.bwMHz / 2, e.freqMHz + e.bwMHz / 2, 'Occupied channel')}`;
    let envB = adv(`
      <div class="grid2">
        ${sel('env.model', 'Propagation model', [['fspl_diff', 'Free space + earth/obstacle diffraction (P.525+P.526)'], ['tworay', 'Two-ray ground reflection + diffraction'], ['fspl', 'Free space only (P.525)']], { full: true })}
        ${sel('env.kFactor', 'Earth k-factor', [[4 / 3, '4/3 standard atmosphere'], [1, '1.0 (no refraction)'], [2 / 3, '2/3 sub-refraction (worst)'], [1.5, '1.5'], [2, '2.0 super-refraction']])}
        ${num('env.rainRate', 'Rain rate <b>mm/h</b>', { min: 0, hint: 'ITU-R P.838-3 · 25 = heavy' })}
        ${num('env.miscLoss', 'Extra loss <b>dB</b>', { min: 0, hint: 'foliage, airframe, radome' })}
        ${num('env.xpd', 'Cross-pol isolation <b>dB</b>', { min: 0, hint: 'XPD between orthogonal pol.' })}
        ${num('env.fresnelPct', 'Required Fresnel clearance <b>%</b>', { min: 0, max: 100, hint: '60 % = classic clear line of sight' })}
      </div>
      <div style="margin-top:8px">${chk('env.richScatter', 'Rich multipath (ideal MIMO separation even co-polarised)')}</div>`) + `
      <div class="sect">TERRAIN OBSTACLE</div>
      ${chk('env.obstacle.enabled', 'Add obstacle (hill / building / trees) on path')}
      ${e.obstacle.enabled ? `<div class="grid2" style="margin-top:8px">${num('env.obstacle.distM', 'Distance from GCS <b>m</b>', { min: 0 })}${num('env.obstacle.heightM', 'Height AGL <b>m</b>', { min: 0 })}</div>` : ''}`;
    $('#cfg').innerHTML = modeBar() +
      panel('chan', '', 'RF CHANNEL', 'FREQ · BW · WAVEFORM', chan) +
      panel('env', '', 'ENVIRONMENT', S.ui.expert ? 'PROPAGATION' : 'OBSTACLES', envB) +
      unitPanel('air') + unitPanel('ground');
  }

  function unitPanel(u) {
    const U = S[u], isAir = u === 'air', f = S.env.freqMHz;
    const nAct = U.portMode === 'single' ? 1 : U.numPorts;
    const perPort = U.portMode === 'single' || U.portMode === 'switched' ? U.txPowerDbm : U.powerSpec === 'total' ? U.txPowerDbm - 10 * Math.log10(nAct) : U.txPowerDbm;
    let ports = '';
    for (let i = 0; i < U.numPorts; i++) ports += portBlock(u, i, i >= nAct);
    const body = `
      <div class="grid2">
        <div class="f full"><label>Unit name${tip(u + '.name')}</label><input type="text" data-k="${u}.name" value="${esc(U.name)}"></div>
        ${num(u + '.fMin', 'Supported freq min <b>MHz</b>')}${num(u + '.fMax', 'Supported freq max <b>MHz</b>')}
        <div class="f full">${rangeHtml(U.fMin, U.fMax, 'Supported range')}</div>
        ${pwField(u, 'TX power (rated)')}
        ${adv(num(u + '.nf', 'Receiver noise figure <b>dB</b>', { min: 0, hint: 'from datasheet; typ. 3–8 dB' }))}
        ${sel(u + '.numPorts', 'Number of RF ports', [[1, '1 port'], [2, '2 ports'], [3, '3 ports'], [4, '4 ports']], { struct: true })}
        ${sel(u + '.portMode', 'RF port operation', [['single', 'Single port'], ['switched', 'Switched — one port at a time'], ['diversity', 'Simultaneous — diversity (MRC/STBC)'], ['mimo', 'Simultaneous — adaptive MIMO']], { struct: true })}
        <div class="f full"><label>Power rating applies to${tip(u + '.powerSpec')}</label>${seg(u + '.powerSpec', [['total', 'Total (split across ports)'], ['perPort', 'Each port (per chain)']])}</div>
      </div>
      <div class="modeDesc">${MODE_DESC[U.portMode]}<br><b style="color:#fff">→ ${nAct} active port${nAct > 1 ? 's' : ''} · ${f1(perPort)} dBm (${fmtPw(perPort)}) per port</b></div>
      <div class="sect">PLATFORM</div>
      <div class="grid2">
        <div class="f full"><label>Mounting${tip(u + '.moving')}</label>${seg(u + '.moving', [[false, 'Static'], [true, 'Moving']])}</div>
        ${num(u + '.height', isAir ? 'Altitude AGL <b>m</b>' : 'Antenna height AGL <b>m</b>', { min: 0 })}
        ${U.moving ? num(u + '.speed', `Max speed <b>m/s</b>`, { min: 0, hint: `${f1(U.speed * 3.6)} km/h · used for Doppler` }) : '<div></div>'}
        ${U.moving && isAir && S.ui.expert ? num(u + '.bank', 'Max bank / roll <b>deg</b>', { min: 0, max: 90, hint: 'rotates linear polarisation' }) : ''}
      </div>
      <div class="sect">RF PORTS · ANTENNAS · CABLES</div>
      ${ports}`;
    return panel(u, isAir ? 'air' : 'gnd', isAir ? '✈ AIR UNIT' : '⌖ GROUND UNIT', esc(U.name).toUpperCase(), body);
  }

  const polName = p => ({ V: 'vertical', H: 'horizontal', '+45': 'slant +45°', '-45': 'slant −45°', RHCP: 'RHCP', LHCP: 'LHCP' })[p] || p;
  function portBlock(u, i, inactive) {
    const p = S[u].ports[i], k = `${u}.ports.${i}`, f = S.env.freqMHz;
    const cl = RF.cableLoss(p, f);
    const dir = (p.hpbwAz || 360) < 360;
    return `<div class="sub" style="${inactive ? 'opacity:.45' : ''}">
      <h3><span>RF PORT ${i + 1}${inactive ? ' · idle in this mode' : ''}</span><em>${f1(p.gain)} dBi · −${f2(cl.totalDb)} dB feed</em></h3>
      <div class="grid2">
        <div class="f full"><label>Antenna type${tip(u + '.ports.' + i + '.antKey')}</label><select data-ant="${u}.${i}">${Object.entries(RF.ANTENNAS).map(([key, a]) => `<option value="${key}"${p.antKey === key ? ' selected' : ''}>${esc(a.label)}</option>`).join('')}</select></div>
        ${num(k + '.gain', 'Antenna gain <b>dBi</b>', { hint: 'pre-filled for this type · type your datasheet value' })}
        ${!S.ui.expert && p.antKey === 'custom' ? `<div class="f"><label>Beam shape${tip(k + '.shape')}</label><div class="seg">${[[360, 'Omni'], [60, 'Directional']].map(([v, t]) => `<button data-seg="${k}.hpbwAz" data-v="${v}" class="${(v === 360) === ((p.hpbwAz || 360) >= 360) ? 'on' : ''}">${t}</button>`).join('')}</div></div>` : ''}
        ${(S.ui.expert || p.antKey === 'custom' ? (h => h) : adv)(sel(k + '.pol', 'Polarisation', [['V', 'Vertical'], ['H', 'Horizontal'], ['+45', 'Slant +45°'], ['-45', 'Slant −45°'], ['RHCP', 'RHCP'], ['LHCP', 'LHCP']]))}
        ${adv(num(k + '.hpbwAz', 'HPBW azimuth <b>°</b>', { min: 1, max: 360, hint: '360 = omni' }))}
        ${adv(num(k + '.hpbwEl', 'HPBW elevation <b>°</b>', { min: 1, max: 360 }))}
        ${dir ? sel(k + '.aim', 'Pointing', [['fixed', 'Fixed mount'], ['track', 'Auto-tracking']], { struct: true }) : ''}
        ${dir && p.aim === 'track' ? adv(num(k + '.pointErr', 'Tracking error <b>°</b>', { min: 0 })) : adv(num(k + '.tilt', 'Mount tilt <b>°</b>', { hint: '+ up / − down (e.g. −90 = facing down)' }))}
      </div>
      ${S.ui.expert ? '' : `<div class="hint">${f1(p.gain)} dBi · ${polName(p.pol)} · beam ${(p.hpbwAz || 360) >= 360 ? 'omni' : Math.round(p.hpbwAz) + '°'} × ${Math.round(p.hpbwEl)}°${p.tilt ? ' · tilt ' + p.tilt + '°' : ''} (beam width follows the gain)</div>`}
      <div class="grid3" style="margin-top:8px">
        ${sel(k + '.cableType', 'Cable', Object.entries(RF.CABLES).map(([key, c]) => [key, c.label]), { struct: true })}
        ${p.cableType !== 'none' ? num(k + '.cableLenM', 'Length <b>m</b>', { min: 0 }) : '<div></div>'}
        ${p.cableType === 'custom' ? num(k + '.cableDbPerM', 'Loss <b>dB/m</b>', { min: 0 }) : adv(num(k + '.connectors', 'Connectors <b>#</b>', { min: 0, step: 1 }))}
        ${p.cableType === 'custom' ? adv(num(k + '.connectors', 'Connectors <b>#</b>', { min: 0, step: 1 })) : ''}
        ${adv(num(k + '.connLossDb', 'Loss / connector <b>dB</b>', { min: 0 }))}
      </div>
      <div class="hint">${p.cableType === 'none' ? 'Antenna mounted directly on the port.' : `${RF.CABLES[p.cableType].label}: ${f2(cl.perM)} dB/m at ${f1(f)} MHz → cable ${f2(cl.cableDb)} dB + connectors ${f2(cl.connDb)} dB = <b style="color:#d9b45f">${f2(cl.totalDb)} dB</b>`}</div>
    </div>`;
  }

  /* ---------- config events */
  const cfg = $('#cfg');
  function onField(e, isChange) {
    const t = e.target;
    if (t.dataset.pw) {
      if (isChange && t.value.trim() === '') { setDefault(t.dataset.pw + '.txPowerDbm'); renderCfg(); schedule(); return; }
      const U = S[t.dataset.pw], x = parseFloat(t.value); if (!isFinite(x)) return;
      U.txPowerDbm = U.txUnit === 'dBm' ? x : U.txUnit === 'mW' ? 10 * Math.log10(Math.max(x, 1e-9)) : 10 * Math.log10(Math.max(x * 1000, 1e-9));
      if (isChange) renderCfg(); schedule(); return;
    }
    if (t.dataset.ant) {
      if (!isChange) return;
      const [u, i] = t.dataset.ant.split('.'); const old = S[u].ports[i];
      S[u].ports[i] = mkPort(t.value, { cableType: old.cableType, cableLenM: old.cableLenM, connectors: old.connectors, connLossDb: old.connLossDb, cableDbPerM: old.cableDbPerM, aim: old.aim, pointErr: old.pointErr });
      renderCfg(); schedule(); return;
    }
    const k = t.dataset.k; if (!k) return;
    if (t.type === 'number' && t.value.trim() === '') { if (isChange) { setDefault(k); renderCfg(); schedule(); } return; }
    let val;
    if (t.type === 'checkbox') val = t.checked;
    else if (t.type === 'number' || t.tagName === 'SELECT' && /^-?[\d.]+(e-?\d+)?$/.test(t.value)) { val = parseFloat(t.value); if (!isFinite(val)) return; }
    else val = t.value;
    if (k === 'env.band') val = t.value;
    if (k === 'env.macEffPct') { S.env.macEff = val / 100; }
    else if (k === 'env.fresnelPct') { S.env.fresnelReq = val / 100; }
    else if (k === 'env.obstacle.distM') { S.env.obstacle.distKm = val / 1000; }
    else setP(k, val);
    if (/ports\.\d+\.gain$/.test(k)) { RF.beamFromGain(getP(k.replace(/\.gain$/, ''))); if (isChange) renderCfg(); }
    if (k === 'env.band') { const b = BANDS.find(b => b.id === val); if (b && b.c) S.env.freqMHz = b.c; }
    if (k === 'env.freqMHz') { const b = BANDS.find(b => b.c === val); S.env.band = b ? b.id : 'custom'; }
    if (k === 'env.profile') { S.env.bwMHz = RF.PROFILES[val].defBw; if (val === 'lora' || val === 'custom') ['air', 'ground'].forEach(u => { if (S[u].portMode === 'mimo') S[u].portMode = 'single'; }); }
    if (k === 'env.customText') parseCustom();
    if (!S.ui.expert && /env\.(band|freqMHz)/.test(k)) syncModuleRange();
    if (!S.ui.expert && k === 'air.speed') S.air.moving = val > 0;
    if (/numPorts|portMode/.test(k)) { const u = k.split('.')[0]; if (S[u].numPorts === 1 && S[u].portMode !== 'single') S[u].portMode = 'single'; }
    if (isChange && (t.dataset.struct || /env\.(band|freqMHz)|txUnit|portMode|numPorts|powerSpec|cable|connectors|connLoss|bwMHz/.test(k))) renderCfg();
    schedule();
  }
  cfg.addEventListener('input', e => onField(e, false));
  cfg.addEventListener('toggle', e => { if (e.target.classList && e.target.classList.contains('stdd')) { S.ui.stdOpen = e.target.open; save(); } }, true);
  cfg.addEventListener('change', e => onField(e, true));
  cfg.addEventListener('click', e => {
    const dd = e.target.closest('[data-def]');
    if (dd) { setDefault(dd.dataset.def); renderCfg(); fillReqInputs(); schedule(); return; }
    const b = e.target.closest('[data-seg]');
    if (b) { let val = b.dataset.v; if (val === 'true' || val === 'false') val = val === 'true'; else if (/^-?\d+(\.\d+)?$/.test(val)) val = +val; setP(b.dataset.seg, val); if (/ports\.\d+\.hpbwAz$/.test(b.dataset.seg)) { if (val < 360) getP(b.dataset.seg.replace(/\.hpbwAz$/, '')).hpbwEl = val; } if (/ports\.\d+\.hpbwAz$/.test(b.dataset.seg)) RF.beamFromGain(getP(b.dataset.seg.replace(/\.hpbwAz$/, ''))); renderCfg(); schedule(); return; }
    if (e.target.id === 'btnStd') { restoreStd(); renderCfg(); fillReqInputs(); schedule(); toast('Standard values restored'); return; }
    const h = e.target.closest('.ph');
    if (h) { const p = h.parentElement, id = p.dataset.pid; S.ui.collapsed[id] = !S.ui.collapsed[id]; p.classList.toggle('collapsed'); save(); }
  });

  /* ======================================================= compute */
  let timer = null, R = null;
  function schedule() { clearTimeout(timer); timer = setTimeout(compute, 90); }
  const env = () => Object.assign({}, S.env, { macEff: S.env.macEff });

  function compute() {
    save();
    const E = env(), A = S.air, G = S.ground;
    const D = Math.max(S.ui.distKm, 0.02) * 1000;
    const dn = RF.computeLink(A, G, E, D), up = RF.computeLink(G, A, E, D);
    const scanMax = Math.min(Math.max(dn.horizon * 1.15, 2000), 3e6);
    const rt = RF.rangeTable(A, G, E, scanMax).map((r, i) => r);
    const rtU = RF.rangeTable(G, A, E, scanMax);
    const r0 = Math.max(rt[0] ? rt[0].rDiv : 0, rtU[0] ? rtU[0].rDiv : 0);
    const chartMax = Math.min(scanMax, Math.max(r0 * 1.35, D * 1.3, 1000));
    const swDn = RF.sweep(A, G, E, chartMax, 220), swUp = RF.sweep(G, A, E, chartMax, 220);
    R = { E, D, dn, up, rt, rtU, scanMax, chartMax, swDn, swUp };
    syncDist(); if (![$('#vT'), $('#vTu')].includes(document.activeElement)) fillTarget();
    renderVerdict(); renderDiag(); renderKpis(); renderLedger(); renderRange(); drawViz(); renderCharts();
    if (S.ui.tab === 'map') drawPolar();
    if (S.ui.tab === 'required') scheduleReq();
    if (S.ui.tab === 'cable') renderCable();
    renderExpected();
    if (S.ui.tab === 'india') renderIndia();
  }

  /* ---------- distance control */
  const dR = $('#distRange'), dN = $('#distNum');
  function syncDist() {
    const max = R ? R.scanMax / 1000 : 100;
    const t = Math.log(Math.max(S.ui.distKm, 0.02) / 0.02) / Math.log(max / 0.02);
    dR.value = Math.round(Math.min(1, Math.max(0, t)) * 1000);
    if (document.activeElement !== dN) dN.value = Math.round(S.ui.distKm * 1000 * 10) / 10;
  }
  dR.addEventListener('input', () => { const max = R ? R.scanMax / 1000 : 100; S.ui.distKm = +(0.02 * Math.pow(max / 0.02, dR.value / 1000)).toPrecision(4); dN.value = Math.round(S.ui.distKm * 10000) / 10; schedule(); });
  dN.addEventListener('input', () => { const x = parseFloat(dN.value); if (x > 0) { S.ui.distKm = x / 1000; schedule(); } });

  /* ======================================================= results: verdict · diagnosis · KPIs */
  const FR = () => +S.env.fresnelReq || 0.6;
  const target = () => (+S.ui.req.T || 0) * (+S.ui.req.Tu || 1e6);
  const bwName = b => b < 1 ? +(b * 1000).toFixed(1) + ' kHz' : b + ' MHz';
  const lowRange = rows => rows[0] ? rows[0].rDiv : 0;
  function rangeFor(rows, T) { let r = 0; rows.forEach(x => { if (x.net >= T) r = Math.max(r, x.rDiv); if (x.rSm !== null && x.net * x.Ns >= T) r = Math.max(r, x.rSm || 0); }); return r; }
  const clone = o => JSON.parse(JSON.stringify(o));
  /** re-run the link with a modified copy of the configuration (what-if) */
  function sim(mod) {
    const A = clone(S.air), G = clone(S.ground), E = clone(env());
    mod(A, G, E);
    return { dn: RF.computeLink(A, G, E, R.D), up: RF.computeLink(G, A, E, R.D) };
  }
  const reliable = s => s.dn.margin >= S.env.fadeMargin && s.up.margin >= S.env.fadeMargin;
  function simRes(s, only) {
    const show = only ? [only] : ['dn', 'up'];
    const m = Math.min(...show.map(k => s[k].margin)), c = m < 0 ? 'neg' : m < S.env.fadeMargin ? 'amb' : 'pos';
    return '<span class="res ' + c + '">→ ' + show.map(k => (k === 'dn' ? '▼ ' : '▲ ') + fmtRate(s[k].net)).join(' · ') + ' · margin ' + sgn(m) + ' dB</span>';
  }
  /** smallest x in [lo,hi] where pred(x) holds (pred assumed monotone); null if never */
  function findMin(lo, hi, pred, it) { if (!pred(hi)) return null; if (pred(lo)) return lo; for (let i = 0; i < (it || 22); i++) { const m = (lo + hi) / 2; if (pred(m)) hi = m; else lo = m; } return hi; }
  const uName = u => '<b>' + esc(S[u].name) + '</b>';
  const keepFeed = p => ({ cableType: p.cableType, cableLenM: p.cableLenM, connectors: p.connectors, connLossDb: p.connLossDb, cableDbPerM: p.cableDbPerM });

  /* ---------- output power of each unit (always shown) */
  function powerStrip() {
    const one = (u, L, cls, toward) => {
      const U = S[u], per = L.ports.pmwDbm, n = L.ports.nt, tot = per + 10 * Math.log10(Math.max(n, 1));
      return '<div class="pwc ' + cls + '"><div class="k">' + (u === 'air' ? '✈ ' : '⌂ ') + esc(U.name) + ' · output power' + tip('r.pwr') + '</div>' +
        '<div class="v">' + f1(tot) + ' <small>dBm</small> <span class="mw">' + fmtPw(tot) + '</span></div>' +
        '<div class="s">' + (n > 1 ? n + ' ports × ' + f1(per) + ' dBm (' + fmtPw(per) + ') each' : '1 port · ' + f1(per) + ' dBm') +
        ' · rated ' + f1(U.txPowerDbm) + ' dBm ' + (U.powerSpec === 'perPort' || U.powerSpec === 'per' ? 'per port' : 'total') + '</div>' +
        '<div class="s">Radiated toward ' + toward + ' (EIRP, after cable and antenna): <b>' + f1(L.eirp) + ' dBm · ' + fmtPw(L.eirp) + '</b></div></div>';
    };
    return '<div class="pwrow">' + one('air', R.dn, 'air', 'the ground') + one('ground', R.up, 'gnd', 'the aircraft') + '</div>';
  }

  /* ---------- verdict card */
  function renderVerdict() {
    const { dn, up, rt, rtU } = R, T = target(), fm = S.env.fadeMargin, f = S.env.freqMHz;
    const freqBad = ['air', 'ground'].some(u => f < S[u].fMin || f > S[u].fMax);
    const down = dn.status === 'down' || up.status === 'down' || freqBad;
    const marg = dn.status === 'marginal' || up.status === 'marginal';
    const tMiss = T > 0 && (dn.net < T || up.net < T);
    const st = down ? 'down' : marg || tMiss ? 'marginal' : 'ok';
    const dist = fmtKm(R.D);
    let title, sub;
    if (freqBad) { title = 'LINK CANNOT WORK'; sub = 'The operating frequency is outside what one of the radio modules supports. See the first problem below.'; }
    else if (down) {
      const w = [dn.status === 'down' && 'downlink (air → ground)', up.status === 'down' && 'uplink (ground → air)'].filter(Boolean).join(' and ');
      title = 'LINK FAILS AT ' + dist; sub = 'The ' + w + ' signal is too weak to carry even the slowest data rate. The fixes below show what would make it work.';
    } else if (marg) { title = 'LINK WORKS AT ' + dist + ', BUT NOT RELIABLY'; sub = 'It connects, but has less than the ' + fm + ' dB safety reserve needed to ride through fades, turns and reflections. Expect drop-outs.'; }
    else if (tMiss) { title = 'LINK WORKS AT ' + dist + ', BUT TOO SLOW'; sub = 'The link is reliable, but it can’t carry your required ' + fmtRate(T) + ' in ' + (dn.net < T && up.net < T ? 'either direction' : dn.net < T ? 'the downlink' : 'the uplink') + '.'; }
    else { title = 'LINK WORKS RELIABLY AT ' + dist; sub = 'Both directions connect with at least ' + fm + ' dB of safety margin' + (T > 0 ? ' and meet your required ' + fmtRate(T) : '') + '.'; }
    const icon = st === 'ok' ? '✔' : st === 'marginal' ? '!' : '✖';
    const relR = Math.min(lowRange(rt), lowRange(rtU));
    const tR = T > 0 ? Math.min(rangeFor(rt, T), rangeFor(rtU, T)) : null;
    const mm = Math.min(dn.margin, up.margin);
    const fact = (k, v, s, cls, help) => '<div class="vf ' + (cls || '') + '"><div class="k">' + k + tip(help) + '</div><div class="v">' + v + '</div><div class="s">' + (s || '') + '</div></div>';
    const meets = L => T > 0 ? (L.net >= T ? '<span class="pos">✔ meets ' + fmtRate(T) + '</span>' : '<span class="neg">✖ below ' + fmtRate(T) + '</span>') : '';
    const step = L => L.mcsName + (L.streams > 1 ? ' ×' + L.streams + ' streams' : '');
    const mission = T > 0 ? '<div class="mission ' + (dn.net >= T && up.net >= T && !down ? 'ok' : 'down') + '"><b>MISSION</b> ' + fmtRate(T) + ' at ' + dist + ' → ' +
      (dn.net >= T && up.net >= T && !down ? '<span class="pos">✔ achieved</span>' : '<span class="neg">✖ not achieved</span>' + (tR > 0 ? ' · ' + fmtRate(T) + ' is available up to ' + fmtKm(tR) : ' · ' + fmtRate(T) + ' is not reachable at any distance with this setup') + ' · see the suggested changes below') + '</div>' : '';
    $('#verdict').innerHTML = mission + '<div class="vhead ' + st + '"><div class="vicon">' + icon + '</div><div><div class="vtitle">' + title + tip('r.verdict') + '</div><div class="vsub">' + sub + '</div></div></div>' +
      '<div class="geoline">Ground distance <b>' + fmtM1(R.D) + '</b> · slant range (straight line between the antennas) <b>' + fmtM1(dn.slant) + '</b> · elevation ' + f1(dn.elG) + '° · air unit at ' + fmtKm(S.air.height) + '</div>' +
      '<div class="vfacts">' +
      fact('▼ Downlink speed', fmtRate(dn.net), step(dn) + '<br>' + meets(dn), dn.status, 'r.dl') +
      fact('▲ Uplink speed', fmtRate(up.net), step(up) + '<br>' + meets(up), up.status, 'r.ul') +
      fact('Safety margin', sgn(mm) + ' dB', mm >= fm ? '<span class="pos">✔ needs ≥ ' + fm + ' dB</span>' : '<span class="neg">✖ needs ≥ ' + fm + ' dB</span>', mm < 0 ? 'down' : mm < fm ? 'marginal' : 'ok', 'r.margin') +
      fact('Reliable range', relR > 0 ? fmtKm(relR) : '—', 'at the slowest rate' + (relR > 0 && relR >= dn.horizon * 0.995 ? ' · limited by the radio horizon' : ''), relR >= R.D ? 'ok' : 'down', 'r.range') +
      (T > 0 ? fact('Range for ' + fmtRate(T), tR > 0 ? fmtKm(tR) : 'none', tR >= R.D ? '<span class="pos">✔ covers your distance</span>' : '<span class="neg">✖ shorter than ' + dist + '</span>', tR >= R.D ? 'ok' : 'down', 'r.trange') : '') +
      '</div>' + powerStrip();
  }

  /* ---------- diagnosis & suggestions (every numeric fix is re-simulated) */
  function cableUpgrade() {
    const out = [], swaps = [];
    ['air', 'ground'].forEach(u => RF.activePorts(S[u]).forEach((p, i) => {
      if (p.cableType === 'none' || p.cableType === 'custom' || !(p.cableLenM > 0)) return;
      const to = u === 'air' ? 'LMR-240' : 'LMR-400';
      const a = RF.cableLoss(p, S.env.freqMHz), b = RF.cableLoss(Object.assign({}, p, { cableType: to }), S.env.freqMHz);
      if (a.cableDb - b.cableDb >= 0.4) { swaps.push([u, i, to]); out.push(esc(S[u].name) + ' port ' + (i + 1) + ': ' + p.cableType + ' ' + p.cableLenM + ' m (' + f1(a.totalDb) + ' dB) → ' + to + ' (' + f1(b.totalDb) + ' dB)'); }
    }));
    if (!swaps.length) return null;
    const s = sim((A, G) => swaps.forEach(([u, i, to]) => { (u === 'air' ? A : G).ports[i].cableType = to; }));
    return { text: 'Use lower-loss cable: ' + out.join('; ') + '. Keep cables as short as possible. ', s };
  }

  function renderDiag() {
    const { dn, up, rt, rtU } = R, E = R.E, fm = +E.fadeMargin, f = E.freqMHz, A = S.air, G = S.ground, T = target();
    const items = [], checks = [];
    const add = (sev, title, why, fixes) => items.push({ sev, title, why, fixes: (fixes || []).filter(Boolean) });
    const check = (name, ok) => checks.push({ name, ok });

    // 1 · frequency
    const lo = Math.max(A.fMin, G.fMin), hi = Math.min(A.fMax, G.fMax);
    const fBad = ['air', 'ground'].filter(u => f < S[u].fMin || f > S[u].fMax);
    check('Frequency supported', !fBad.length);
    if (fBad.length) {
      const fx = [];
      if (lo <= hi) { const c = +((lo + hi) / 2).toFixed(1); const s = sim((a, g, e) => { e.freqMHz = c; }); fx.push('Set the operating frequency inside <b>' + lo + '–' + hi + ' MHz</b>, the range both modules share (e.g. ' + c + ' MHz). ' + simRes(s)); }
      else fx.push('The two modules share <b>no frequency</b> (' + A.fMin + '–' + A.fMax + ' vs ' + G.fMin + '–' + G.fMax + ' MHz). Use modules for the same band.');
      fx.push('Double-check the supported range you entered against each module’s datasheet.');
      add('err', fBad.map(uName).join(' and ') + ' can’t operate at ' + f + ' MHz', 'A radio only transmits and receives inside its supported frequency range. Outside it there is no link at all, whatever the other numbers say.', fx);
    }

    // 2 · line of sight / horizon / Fresnel
    // the 60 % rule corresponds to ≈0 dB diffraction loss (P.526 v ≈ −0.8), so only flag when it actually costs signal
    const losOk = !dn.beyondHorizon && (dn.clearance >= FR() || dn.diff < 1);
    check('Line of sight', losOk);
    if (!losOk) {
      const good = s => !s.dn.beyondHorizon && s.dn.clearance >= FR();
      const fx = [];
      const hG = findMin(0, 300, h => good(sim((a, g) => { g.height = h; })));
      if (hG !== null) { const h = Math.ceil(hG); fx.push('Raise the ground antenna from ' + G.height + ' m to <b>' + h + ' m</b> (mast, tower or rooftop). ' + simRes(sim((a, g) => { g.height = h; }))); }
      const hA = findMin(0, 12000, h => good(sim(a => { a.height = h; })));
      if (hA !== null) { const h = Math.ceil(hA); fx.push((A.moving ? 'Fly' : 'Mount the air unit') + ' at <b>' + h + ' m</b> instead of ' + A.height + ' m. ' + simRes(sim(a => { a.height = h; }))); }
      if (S.env.obstacle.enabled) fx.push('Move the ground station so the ' + S.env.obstacle.heightM + ' m obstacle is not between the units, or put the antenna on top of it.');
      if (dn.beyondHorizon) add('err', 'Beyond the radio horizon: ' + fmtKm(R.D) + ' is further than the ' + fmtKm(dn.horizon) + ' these antennas can “see”', 'The Earth’s curve blocks the direct path. The signal can only bend over it, which costs a lot of signal and is unreliable.', fx);
      else add(dn.clearance < 0 ? 'err' : 'wrn',
        dn.clearance < 0 ? 'Line of sight is blocked (' + (S.env.obstacle.enabled ? 'obstacle or ' : '') + 'Earth’s curve), costing ' + f1(dn.diff) + ' dB' : 'Signal path too close to the ground: only ' + (dn.clearance * 100).toFixed(0) + ' % of the Fresnel zone is clear (−' + f1(dn.diff) + ' dB)',
        'Radio waves need a “football-shaped” space around the straight line (the Fresnel zone). If ground or obstacles cut into more than 40 % of it, the signal is weakened, here by ' + f1(dn.diff) + ' dB.', fx);
    }

    // 3 · weak link / margin
    const dirs = [['dn', dn, A, G, 'Downlink (air → ground)'], ['up', up, G, A, 'Uplink (ground → air)']];
    const weak = dirs.filter(x => x[1].margin < fm);
    check('Safety margin', !weak.length);
    if (weak.length && !fBad.length) {
      const fx = [];
      weak.forEach(([k, L, tx]) => {
        const P = +(tx.txPowerDbm + fm - L.margin + 0.1).toFixed(1);
        const s = sim((a, g) => { (tx.role === 'air' ? a : g).txPowerDbm = P; });
        fx.push('Raise ' + uName(tx.role) + ' TX power from ' + f1(tx.txPowerDbm) + ' dBm (' + fmtPw(tx.txPowerDbm) + ') to <b>' + f1(P) + ' dBm (' + fmtPw(P) + ')</b>' + (P > 36 ? ', which is above 4 W: check the module’s maximum and your local legal limit' : '') + '. ' + simRes(s, k));
      });
      const gAct = RF.activePorts(G), curG = Math.max(...gAct.map(p => p.gain));
      for (const key of ['collinear12', 'patch', 'helical', 'yagi', 'panel18', 'dish24'].filter(k => RF.ANTENNAS[k].gain > curG + 1)) {
        const ant = RF.ANTENNAS[key], dirA = ant.az < 360;
        const s = sim((a, g) => { gAct.forEach((p, i) => { g.ports[i] = Object.assign(mkPort(key), keepFeed(p), { pol: ant.pol === 'RHCP' ? 'RHCP' : p.pol, aim: dirA ? 'track' : 'fixed' }); }); });
        if (reliable(s)) { fx.push('Use a higher-gain ground antenna: <b>' + ant.label + '</b>' + (dirA ? ' on an <b>auto-tracking</b> mount (a directional antenna must follow the aircraft)' : '') + '. The ground antenna helps both directions. ' + simRes(s)); break; }
      }
      const cu = cableUpgrade(); if (cu) fx.push(cu.text + simRes(cu.s));
      const bws = (RF.PROFILES[E.profile].bws || []).filter(b => b < E.bwMHz).sort((a, b) => b - a);
      for (const bw of bws) { const s = sim((a, g, e) => { e.bwMHz = bw; }); if (reliable(s)) { fx.push('Use a narrower channel: <b>' + bwName(bw) + '</b> instead of ' + bwName(E.bwMHz) + '. Less noise gets in so range improves, but the top speed drops. ' + simRes(s)); break; } }
      const relR = Math.min(lowRange(rt), lowRange(rtU));
      fx.push(relR > 0 ? 'Or keep the distance within <b>' + fmtKm(relR) + '</b>, the reliable range of the current setup.' : 'With the current setup the link is not reliable at any distance; apply one of the fixes above.');
      const worst = weak.reduce((a, b) => a[1].margin < b[1].margin ? a : b)[1];
      add(worst.margin < 0 ? 'err' : 'wrn',
        (worst.margin < 0 ? 'Signal too weak to connect' : 'Safety margin too small') + ': ' + weak.map(x => x[4].split(' (')[0].toLowerCase() + ' ' + sgn(x[1].margin) + ' dB').join(', ') + ' (needs ≥ ' + fm + ' dB)',
        worst.margin < 0 ? 'The received signal is below what the radio needs for its slowest data rate, so there is no link at ' + fmtKm(R.D) + '.' : 'Margin is your reserve against fades from banking turns, reflections, rain and antenna nulls. With less than ' + fm + ' dB the link will drop out from time to time.', fx);
    }

    // 4 · required throughput
    if (T > 0) {
      const miss = dirs.filter(x => x[1].net < T);
      check('Required speed', !miss.length);
      if (miss.length && !fBad.length) {
        const fx = [];
        miss.forEach(([k, L, tx, rx, nm]) => {
          const r = RF.requiredPower(tx, rx, E, R.D, T);
          if (r.feasible && r.dbm <= 47) fx.push(nm + ': set ' + uName(tx.role) + ' TX power to <b>' + f1(r.dbm) + ' dBm (' + fmtPw(r.dbm) + ')</b> (now ' + f1(tx.txPowerDbm) + ' dBm)' + (r.dbm > 36 ? ', above 4 W: check the module and legal limits' : '') + '. <span class="res pos">→ ' + fmtRate(r.link.net) + '</span>');
          else fx.push(nm + ': more TX power alone can’t reach ' + fmtRate(T) + ' here (it would need ' + (r.feasible ? f1(r.dbm) + ' dBm' : 'more than 60 dBm') + ').');
        });
        { const gAct = RF.activePorts(G), curG = Math.max(...gAct.map(p => p.gain));
          for (const key of ['collinear12', 'patch', 'helical', 'yagi', 'panel18', 'dish24'].filter(k => RF.ANTENNAS[k].gain > curG + 1)) {
            const ant = RF.ANTENNAS[key], dirA = ant.az < 360;
            const s = sim((a, g) => { gAct.forEach((p, i) => { g.ports[i] = Object.assign(mkPort(key), keepFeed(p), { pol: ant.pol === 'RHCP' ? 'RHCP' : p.pol, aim: dirA ? 'track' : 'fixed' }); }); });
            if (s.dn.net >= T && s.up.net >= T && reliable(s)) { fx.push('Or keep the power and use a higher-gain ground antenna: <b>' + ant.label + '</b>' + (dirA ? ' on an <b>auto-tracking</b> mount' : '') + '. ' + simRes(s)); break; }
          } }
        let best = null;
        (RF.PROFILES[E.profile].bws || []).filter(b => b !== E.bwMHz).forEach(bw => { const s = sim((a, g, e) => { e.bwMHz = bw; }); if (s.dn.net >= T && s.up.net >= T && reliable(s) && (!best || bw < best.bw)) best = { bw, s }; });
        if (best) fx.push('Change the channel to <b>' + bwName(best.bw) + '</b> instead of ' + bwName(E.bwMHz) + ' (no other change). ' + simRes(best.s));
        if (A.portMode === 'mimo' && G.portMode === 'mimo' && dn.sm && !dn.useSm) {
          const s = sim((a, g) => [a, g].forEach(U => U.ports.forEach((p, i) => { p.pol = i % 2 ? 'H' : 'V'; })));
          if (s.dn.net > dn.net * 1.2) fx.push('Use <b>cross-polarised antennas</b> (port 1 vertical, port 2 horizontal) at both ends so MIMO can send 2 streams. ' + simRes(s));
        }
        const tR = Math.min(rangeFor(rt, T), rangeFor(rtU, T));
        fx.push(tR > 0 ? 'With the current setup, ' + fmtRate(T) + ' is available up to <b>' + fmtKm(tR) + '</b>.' : fmtRate(T) + ' isn’t reachable at any distance with this waveform and channel width' + (E.profile === 'lora' ? '. LoRa is built for long range at low speed (kbps), not Mbps' : '') + '.');
        add('wrn', 'Slower than your required ' + fmtRate(T) + ': ' + miss.map(x => x[4].split(' (')[0].toLowerCase() + ' gives ' + fmtRate(x[1].net)).join(', '),
          'This is the speed left for your data after protocol overhead, with the safety margin kept. Below it, video or payload data will stutter or fail.', fx);
      }
    }

    // 5 · antenna aim / pattern
    let aimOk = true;
    const linkGood = !weak.length && !(T > 0 && (dn.net < T || up.net < T));
    ['air', 'ground'].forEach(u => {
      const U = S[u], el = u === 'air' ? dn.elA : dn.elG;
      // group the ports of one unit that miss the peer; describe the worst one
      const bad = RF.activePorts(U).map((p, i) => ({ p, i, lost: p.gain - RF.antennaGain(p, el) })).filter(x => x.lost >= 3);
      if (!bad.length) return;
      aimOk = false;
      const { p, lost } = bad.reduce((a, b) => a.lost > b.lost ? a : b), idx = bad.map(x => x.i);
      {
        const omni = (p.hpbwAz || 360) >= 360, fx = [];
        const onPort = fn => sim((a, g) => idx.forEach(i => fn((u === 'air' ? a : g).ports[i])));
        if (omni) {
          if (p.gain > 3) fx.push('Use a wider-beam antenna such as a <b>half-wave dipole</b> (2 dBi, ±39° beam). It has less peak gain but sends more toward the peer. ' + simRes(onPort(P => Object.assign(P, mkPort('dipole'), keepFeed(P), { pol: P.pol }))));
          const dh = Math.abs(dn.h2 - dn.h1), dOk = dh / Math.tan(Math.max(p.hpbwEl / 2, 0.5) * Math.PI / 180);
          fx.push('This antenna works best beyond about <b>' + fmtKm(dOk) + '</b>, where the peer is inside its ±' + f1(p.hpbwEl / 2) + '° beam.');
          if (u === 'air' && Math.abs(p.tilt || 0) < 1) fx.push('If it is mounted sideways or upside-down, set its mount tilt in Expert mode.');
        } else {
          fx.push('Put it on an <b>auto-tracking</b> mount so it always points at the peer. ' + simRes(onPort(P => { P.aim = 'track'; })));
          const tl = Math.round(el);
          fx.push('Or tilt it to <b>' + tl + '°</b> (the current angle to the peer; Expert mode). ' + simRes(onPort(P => { P.aim = 'fixed'; P.tilt = tl; })));
        }
        add(linkGood ? 'inf' : 'wrn', uName(u) + ' ' + (idx.length > 1 ? 'ports ' + idx.map(i => i + 1).join(' & ') : 'port ' + (idx[0] + 1)) + ': antenna not facing the peer (−' + f1(lost) + ' dB)' + (linkGood ? ', but the link still works' : ''),
          omni ? 'The peer is ' + f1(Math.abs(el)) + '° ' + (el >= 0 ? 'above' : 'below') + ' the horizon, outside this omni’s beam (±' + f1(p.hpbwEl / 2) + '°). Omni antennas send their signal in a flat disc, and higher-gain omnis make it flatter, so an aircraft overhead or close by falls in the weak zone.'
            : 'This directional antenna points at ' + f1(p.tilt || 0) + '°, but the peer is at ' + f1(el) + '°. Its gain falls off quickly outside its ' + f1(p.hpbwEl) + '° beam.', fx);
      }
    });
    check('Antenna aim', aimOk);
    ['air', 'ground'].forEach(u => RF.activePorts(S[u]).forEach((p, i) => {
      if ((p.hpbwAz || 360) < 360 && p.aim !== 'track' && (A.moving || G.moving)) add('inf', uName(u) + ' port ' + (i + 1) + ': fixed directional antenna on a moving link',
        'The calculation assumes it points at the other unit left-to-right. In flight the aircraft moves around, and a ' + f1(p.hpbwAz) + '° wide beam can lose it.',
        ['Use an <b>auto-tracking</b> mount, or an omni antenna if the aircraft flies all around the station.']);
    }));

    // 6 · polarisation
    const pa = RF.activePorts(A)[0].pol, pg = RF.activePorts(G)[0].pol;
    const pl0 = RF.polLoss(pa, pg, 0, E.xpd);
    check('Polarisation', pl0 < 2);
    if (pl0 >= 2) {
      const s = sim((a, g) => g.ports.forEach((p, i) => { p.pol = a.ports[i] ? a.ports[i].pol : pa; }));
      add('wrn', 'Polarisation mismatch: air antenna ' + polName(pa) + ', ground ' + polName(pg) + ' (−' + f1(pl0) + ' dB)',
        'Both antennas must be oriented the same way. Vertical vs horizontal loses about 20 dB; linear vs circular loses 3 dB.',
        ['Match the ground antenna polarisation to the air unit (' + polName(pa) + '). ' + simRes(s)]);
    }
    if (A.moving && A.bank > 0 && POL_LIN(pa) && POL_LIN(pg)) {
      const pb = RF.polLoss(pa, pg, A.bank, E.xpd) - pl0;
      if (pb > 1) {
        const s = sim((a, g) => { a.ports.forEach(p => { p.pol = 'RHCP'; }); g.ports.forEach(p => { p.pol = 'RHCP'; }); });
        add('inf', 'Banking costs up to ' + f1(pb) + ' dB (' + A.bank + '° roll tilts the linear antennas apart)', 'When the aircraft rolls, its antenna tilts relative to the ground antenna. The budget already includes this worst case.',
          ['Use <b>circular-polarised (RHCP) antennas at both ends</b>; they don’t care about roll. ' + simRes(s)]);
      }
    }

    // 7 · MIMO
    if (A.portMode === 'mimo' && G.portMode === 'mimo' && dn.sm && !dn.useSm && !(T > 0 && dn.net < T)) {
      const s = sim((a, g) => [a, g].forEach(U => U.ports.forEach((p, i) => { p.pol = i % 2 ? 'H' : 'V'; })));
      add('inf', 'MIMO is running as diversity (one stream)', 'MIMO only doubles speed when the two antenna paths are different enough. With same-orientation antennas in open sky they are not, so the radio sends one stream.',
        [s.dn.net > dn.net * 1.2 ? 'Use <b>cross-polarised pairs</b> (port 1 vertical, port 2 horizontal) at both ends. ' + simRes(s) : 'Cross-polarised antennas would not add speed at this distance; the signal is too weak for 2 streams.']);
    }
    if ((A.portMode === 'mimo') !== (G.portMode === 'mimo') && (A.portMode === 'mimo' || G.portMode === 'mimo')) {
      const other = A.portMode === 'mimo' ? 'ground' : 'air';
      add('inf', 'Only one end is set to MIMO', 'Sending separate streams needs MIMO at both ends, so the link falls back to diversity.',
        [S[other].numPorts > 1 ? 'Set ' + uName(other) + ' port operation to <b>adaptive MIMO</b> if the radio supports it. ' + simRes(sim((a, g) => { (other === 'air' ? a : g).portMode = 'mimo'; })) : 'The ' + esc(S[other].name) + ' has one port, so MIMO is not possible.']);
    }

    // 8 · Doppler
    if (isFinite(dn.iciSir) && dn.iciSir < 25) add('wrn', 'Movement (Doppler) limits signal quality to ' + f1(dn.iciSir) + ' dB',
      'At ' + f1(dn.vRel) + ' m/s the frequency shifts by ' + dn.doppler.toFixed(0) + ' Hz, which blurs the OFDM sub-carriers and caps the top data rate.',
      ['A wider channel (wider sub-carrier spacing) or a lower speed reduces this.']);

    // 9 · cable loss while the link is otherwise fine
    if (!weak.length) {
      const big = [];
      ['air', 'ground'].forEach(u => RF.activePorts(S[u]).forEach((p, i) => { const l = RF.cableLoss(p, f).totalDb; if (l > 2) big.push(esc(S[u].name) + ' port ' + (i + 1) + ' ' + f1(l) + ' dB'); }));
      if (big.length) { const cu = cableUpgrade(); add('inf', 'High cable loss: ' + big.join(', '), 'Every dB lost in cable is lost twice: on transmit and on receive. 3 dB is half the power.', [cu ? cu.text + simRes(cu.s) : 'Shorten the cable run or mount the radio closer to the antenna.']); }
    }

    // 10 · lots of spare power
    dirs.forEach(([k, L, tx, rx, nm]) => {
      if (!(L.margin > fm + 12) || L.kSel !== L.table.length - 1) return;
      const r = RF.requiredPower(tx, rx, E, R.D, L.net);
      if (r.feasible && r.dbm < tx.txPowerDbm - 6) add('inf', nm + ': plenty of spare signal', 'The radio already runs at its fastest rate step here with signal to spare.',
        ['You could lower ' + uName(tx.role) + ' TX power to about <b>' + f1(Math.ceil(r.dbm)) + ' dBm (' + fmtPw(Math.ceil(r.dbm)) + ')</b> and keep the same speed. That saves battery, reduces heat and causes less interference; or keep it as extra reserve for longer range.']);
    });

    // 11 · regulatory / assumptions
    const eMax = Math.max(dn.eirp, up.eirp);
    if (eMax > 30) add('inf', 'High radiated power (EIRP up to ' + f1(eMax) + ' dBm, ' + fmtPw(eMax) + ')', 'Radiated power is legally limited in most bands and countries.',
      ['Check your local rules, e.g. FCC §15.247 at 2.4 GHz ≈ 36 dBm point-to-multipoint, ETSI EN 300 328 (Europe) = 20 dBm at 2.4 GHz.']);
    if (fm < 10) add('inf', 'Fade margin set below 10 dB', 'Airborne links see deep, fast fades from multipath, airframe shadowing and antenna nulls.', ['Use 10 dB or more for flying links (Expert mode → RF channel).']);

    if (!items.some(x => x.sev === 'err' || x.sev === 'wrn')) items.unshift({ sev: 'ok', title: 'No problems found', why: 'All checks passed: the frequency is supported, line of sight is clear, both directions keep at least ' + fm + ' dB of margin' + (T > 0 ? ', your required speed is met' : '') + ', and the antennas face each other.', fixes: [] });

    const order = { err: 0, wrn: 1, ok: 2, inf: 3 }, lab = { err: 'PROBLEM', wrn: 'WARNING', inf: 'TIP', ok: 'ALL GOOD' };
    items.sort((a, b) => order[a.sev] - order[b.sev]);
    const shown = S.ui.nerd ? items : items.filter(x => x.sev !== 'inf'), hidden = items.length - shown.length;
    $('#diag').innerHTML = '<div class="checks">' + checks.map(c => '<span class="chkc ' + (c.ok ? 'pass' : 'fail') + '">' + (c.ok ? '✔' : '✖') + ' ' + c.name + '</span>').join('') + '</div>' +
      shown.map(it => '<div class="dg ' + it.sev + '"><div class="dgh"><b>' + lab[it.sev] + '</b><span>' + it.title + '</span></div>' +
        '<div class="dgw"><em>Why it matters</em>' + it.why + '</div>' +
        (it.fixes.length ? '<div class="dgf"><em>' + (it.sev === 'inf' ? 'Suggestion' : 'How to fix it') + '</em><ul>' + it.fixes.map(x => '<li>' + x + '</li>').join('') + '</ul></div>' : '') + '</div>').join('') +
      (hidden ? '<div class="hint" style="margin-top:8px">' + hidden + ' more optimisation tip' + (hidden > 1 ? 's' : '') + ' hidden. Turn on <b>NERD STATS</b> (top right) to see them.</div>' : '');
  }
  const POL_LIN = p => !/CP$/.test(p);

  /* ---------- KPI tiles (grouped) */
  function kpi(k, val, unit, sub, cls, help) {
    return '<div class="kpi ' + (cls || '') + '"><div class="k">' + k + tip(help) + '</div><div class="v">' + val + '<small>' + (unit || '') + '</small></div><div class="s">' + (sub || '') + '</div></div>';
  }
  function splitRate(bps) { const s = fmtRate(bps).split(' '); return [s[0], s[1] || '']; }
  function renderKpis() {
    const { dn, up } = R;
    const sensOf = L => L.table.length ? L.noiseDbm + L.table[0].snr + (L.table[0].useImpl ? S.env.implMargin : 0) : NaN;
    const grp = (t, help, tiles) => '<div class="kgroup"><div class="kgt">' + t + tip(help) + '</div><div class="kpis">' + tiles + '</div></div>';
    $('#kpis').innerHTML =
      grp('SIGNAL', 'g.signal',
        kpi('RX power · at ground', f1(dn.prx), 'dBm', 'needs ≥ ' + f1(sensOf(dn)) + ' dBm', dn.status, 'k.prxdn') +
        kpi('RX power · at air', f1(up.prx), 'dBm', 'needs ≥ ' + f1(sensOf(up)) + ' dBm', up.status, 'k.prxup') +
        kpi('Signal quality (SINR)', f1(dn.sinrSel), 'dB', '▼ downlink · ▲ uplink ' + f1(up.sinrSel) + ' dB', '', 'k.sinr') +
        kpi('Noise floor', f1(dn.noiseDbm), 'dBm', 'ground RX · ' + bwName(S.env.bwMHz) + ' channel', '', 'k.noise') +
        kpi('Theoretical max (DL)', ...splitRate(dn.shannon), 'Shannon limit at this SINR', '', 'k.shannon')) +
      grp('PATH &amp; GEOMETRY', 'g.path',
        kpi('Spreading loss', f1(dn.fspl), 'dB', 'straight-line range ' + fmtM1(dn.slant), '', 'k.fspl') +
        kpi('Total path loss', f1(dn.pathLoss), 'dB', 'blockage ' + f1(dn.diff + dn.twoRay) + ' · air ' + f2(dn.gas) + ' · rain ' + f2(dn.rain), '', 'k.pl') +
        kpi('Fresnel clearance', isFinite(dn.clearance) ? (dn.clearance * 100).toFixed(0) : '—', '%', dn.clearance >= FR() ? 'clear (≥ ' + Math.round(FR() * 100) + ' %)' : dn.clearance >= 0 ? 'partly blocked' : 'BLOCKED', dn.clearance >= FR() ? 'ok' : dn.clearance >= 0 ? 'marginal' : 'down', 'k.fresnel') +
        kpi('Elevation angle', f1(dn.elG), '°', 'looking up from the ground station', '', 'k.elev') +
        kpi('Radio horizon', fmtKm(dn.horizon), '', dn.beyondHorizon ? 'distance is BEYOND it' : 'distance is within it', dn.beyondHorizon ? 'down' : 'ok', 'k.horizon') +
        kpi('Doppler shift', dn.doppler < 1000 ? dn.doppler.toFixed(0) : (dn.doppler / 1000).toFixed(2), dn.doppler < 1000 ? 'Hz' : 'kHz', isFinite(dn.iciSir) ? 'caps SINR at ' + f1(dn.iciSir) + ' dB' : 'relative speed ' + f1(dn.vRel) + ' m/s', isFinite(dn.iciSir) && dn.iciSir < 25 ? 'marginal' : '', 'k.doppler')) +
      grp('TRANSMIT', 'g.tx',
        kpi('EIRP · air unit', f1(dn.eirp), 'dBm', fmtPw(dn.eirp) + ' toward ground', '', 'k.eirp') +
        kpi('EIRP · ground unit', f1(up.eirp), 'dBm', fmtPw(up.eirp) + ' toward air', '', 'k.eirp'));
  }

  /* ---------- ledger */
  function renderLedger() {
    const { dn, up } = R;
    const row = (n, a, b, cls) => `<tr class="${cls || ''}"><td>${n}${tip('l.' + n)}</td><td class="dn">${a}</td><td class="up">${b}</td></tr>`;
    const g = n => `<tr class="grp"><td colspan="3">${n}</td></tr>`;
    const A = S.air, G = S.ground;
    const gl = L => L.ports.gt.map(x => f1(x)).join(' / ');
    const grl = L => L.ports.gr.map(x => f1(x)).join(' / ');
    const cl = arr => arr.map(x => f2(x)).join(' / ');
    const pl = L => L.ports.PLF.map(r => r.map(x => f1(x)).join(',')).join(' | ');
    $('#ledger').innerHTML = `<tr><th>Item</th><th>Downlink A→G</th><th>Uplink G→A</th></tr>` +
      g('TRANSMITTER') +
      row('Rated TX power', `${f1(A.txPowerDbm)} dBm (${A.powerSpec})`, `${f1(G.txPowerDbm)} dBm (${G.powerSpec})`) +
      row('Active TX ports', `${dn.ports.nt} · ${A.portMode}`, `${up.ports.nt} · ${G.portMode}`) +
      row('Power per port', f1(dn.ports.pmwDbm) + ' dBm', f1(up.ports.pmwDbm) + ' dBm') +
      row('TX feed loss (cable+conn)', '−' + cl(dn.ports.ct) + ' dB', '−' + cl(up.ports.ct) + ' dB') +
      row('TX antenna gain → peer', gl(dn) + ' dBi', gl(up) + ' dBi') +
      row('Combined EIRP → peer', f1(dn.eirp) + ' dBm', f1(up.eirp) + ' dBm', 'tot') +
      g('PATH') +
      row('Ground / slant distance', `${fmtKm(dn.D)} / ${fmtM1(dn.slant)}`, `${fmtKm(up.D)} / ${fmtM1(up.slant)}`) +
      row('Free-space loss (P.525)', '−' + f2(dn.fspl) + ' dB', '−' + f2(up.fspl) + ' dB') +
      row('Diffraction (P.526)', '−' + f2(dn.diff) + ' dB', '−' + f2(up.diff) + ' dB') +
      (S.env.model === 'tworay' ? row('Two-ray excess', '−' + f2(dn.twoRay) + ' dB', '−' + f2(up.twoRay) + ' dB') : '') +
      row('Gaseous absorption (P.676)', '−' + f2(dn.gas) + ' dB', '−' + f2(up.gas) + ' dB') +
      row('Rain (P.838-3/P.530)', '−' + f2(dn.rain) + ' dB', '−' + f2(up.rain) + ' dB') +
      row('Extra loss', '−' + f2(dn.misc) + ' dB', '−' + f2(up.misc) + ' dB') +
      row('Total path loss', '−' + f2(dn.pathLoss) + ' dB', '−' + f2(up.pathLoss) + ' dB', 'tot') +
      g('RECEIVER') +
      row('Polarisation loss (tx×rx)', pl(dn) + ' dB', pl(up) + ' dB') +
      row('RX antenna gain → peer', grl(dn) + ' dBi', grl(up) + ' dBi') +
      row('RX feed loss', '−' + cl(dn.ports.cr) + ' dB', '−' + cl(up.ports.cr) + ' dB') +
      row('RX power (best port)', f2(dn.prx) + ' dBm', f2(up.prx) + ' dBm', 'tot') +
      row('Combined signal (after MRC)', f2(dn.seff) + ' dBm', f2(up.seff) + ' dBm') +
      row('Noise floor kTB+NF', f2(dn.noiseDbm) + ' dBm', f2(up.noiseDbm) + ' dBm') +
      row('SNR (diversity)', f2(dn.snrDiv) + ' dB', f2(up.snrDiv) + ' dB') +
      row('Doppler ICI SIR', isFinite(dn.iciSir) ? f1(dn.iciSir) + ' dB' : '—', isFinite(up.iciSir) ? f1(up.iciSir) + ' dB' : '—') +
      (dn.sm ? row('MIMO stream SINR', dn.sm.sinr.map(f1).join(' / ') + ' dB', up.sm ? up.sm.sinr.map(f1).join(' / ') + ' dB' : '—') : '') +
      row('Effective SINR', f2(dn.sinrSel) + ' dB', f2(up.sinrSel) + ' dB', 'tot') +
      g('RESULT') +
      row('Selected rate step', dn.mcsName + (dn.streams > 1 ? ' ×' + dn.streams : ''), up.mcsName + (up.streams > 1 ? ' ×' + up.streams : '')) +
      row('Margin vs lowest rate', `<span class="${dn.margin < 0 ? 'neg' : dn.margin < S.env.fadeMargin ? 'amb' : 'pos'}">${sgn(dn.margin)} dB</span>`, `<span class="${up.margin < 0 ? 'neg' : up.margin < S.env.fadeMargin ? 'amb' : 'pos'}">${sgn(up.margin)} dB</span>`) +
      row('PHY rate', fmtRate(dn.phy), fmtRate(up.phy)) +
      row('Net throughput', fmtRate(dn.net), fmtRate(up.net), 'tot') +
      row('Shannon capacity bound', fmtRate(dn.shannon), fmtRate(up.shannon));
  }

  /* ---------- range table */
  function renderRange() {
    const { rt, rtU, dn } = R, sm = rt[0] && rt[0].rSm !== null;
    const fmtKm = m => m > 0 ? fmtKmBase(m) : '<span style="color:var(--dim2)">—</span>';
    let h = `<tr><th>Rate step${tip('rt.step')}</th><th>Net / stream${tip('rt.net')}</th><th>Req. SINR${tip('rt.sinr')}</th><th>DL range${tip('rt.dl')}</th><th>UL range${tip('rt.ul')}</th>${sm ? `<th>DL ×${rt[0].Ns}${tip('rt.sm')}</th><th>UL ×${rt[0].Ns}${tip('rt.sm')}</th>` : ''}</tr>`;
    for (let i = rt.length - 1; i >= 0; i--) {
      const a = rt[i], b = rtU[i], cur = i === dn.kSel;
      h += `<tr class="${cur ? 'cur' : ''}"><td>${a.name} <span style="color:var(--dim)">${a.mod}</span></td><td>${fmtRate(a.net)}</td><td>${f1(a.need)} dB</td>
        <td class="dn">${fmtKm(a.rDiv)}</td><td class="up">${fmtKm(b.rDiv)}</td>${sm ? `<td class="dn">${a.rSm > 0 ? fmtRate(a.net * a.Ns) + ' · ' : ''}${fmtKm(a.rSm)}</td><td class="up">${fmtKm(b.rSm)}</td>` : ''}</tr>`;
    }
    $('#rangeTbl').innerHTML = h;
  }

  /* ---------- charts */
  const charts = {};
  const ch = id => charts[id] || (charts[id] = new LineChart(id));
  function renderCharts() {
    const { swDn, swUp, D, dn } = R, km = L => L.D;
    const sens = dn.table.length ? dn.noiseDbm + dn.table[0].snr + (dn.table[0].useImpl ? S.env.implMargin : 0) : null;
    const sensU = R.up.table.length ? R.up.noiseDbm + R.up.table[0].snr + (R.up.table[0].useImpl ? S.env.implMargin : 0) : null;
    const pmin = Math.min(...swDn.map(l => l.prx).filter(isFinite), ...swUp.map(l => l.prx).filter(isFinite));
    ch('chPow').set({
      xlog: true, xlabel: 'ground distance (m)', ylabel: 'dBm', xunit: 'm', yunit: 'dBm', marker: D,
      ymin: Math.max(pmin, (sens || -120) - 30),
      series: [
        { name: 'DL RX power (A→G)', color: '#c39bd3', pts: swDn.map(l => [km(l), l.prx]), fill: 'rgba(195,155,211,.12)' },
        { name: 'UL RX power (G→A)', color: '#7fbf9a', pts: swUp.map(l => [km(l), l.prx]) },
        { name: 'Free-space ref (DL)', color: 'rgba(108,182,201,.55)', dash: [5, 4], width: 1.2, glow: false, pts: swDn.map(l => [km(l), l.prx + l.pathLoss - l.fspl]) }
      ],
      hlines: [sens !== null && { y: sens, label: `GCS sensitivity ${f1(sens)} dBm`, color: '#d9b45f' }, sens !== null && { y: sens + S.env.fadeMargin, label: `+ fade margin`, color: 'rgba(217,112,111,.7)' }, sensU !== null && Math.abs(sensU - sens) > 0.5 && { y: sensU, label: `Air sensitivity ${f1(sensU)} dBm`, color: '#8fa8d8' }].filter(Boolean)
    });
    ch('chThr').set({
      xlog: true, xlabel: 'ground distance (m)', ylabel: 'Mbps', xunit: 'm', yunit: 'Mbps', marker: D, ymin: 0,
      yfmt: v => v < 1 ? (v * 1000).toFixed(1) + 'k' : v.toFixed(2),
      series: [
        { name: 'DL net', color: '#c39bd3', step: true, pts: swDn.map(l => [km(l), l.net / 1e6]), fill: 'rgba(195,155,211,.12)' },
        { name: 'UL net', color: '#7fbf9a', step: true, pts: swUp.map(l => [km(l), l.net / 1e6]) },
        { name: 'Shannon DL ×MAC', color: 'rgba(108,182,201,.5)', dash: [5, 4], width: 1.2, glow: false, pts: swDn.map(l => [km(l), l.shannon * S.env.macEff / 1e6]) }
      ]
    });
  }

  /* ---------- expected throughput tab: what distance can I expect for the speed I need? */
  function speedList() {
    const set = new Set();
    [R.rt, R.rtU].forEach(rows => rows.forEach(x => { set.add(x.net); if (x.rSm !== null && x.Ns > 1) set.add(x.net * x.Ns); }));
    return [...set].sort((a, b) => b - a);
  }
  function renderExpected() {
    if (!R || S.ui.tab !== 'expected') return;
    const { rt, rtU, dn, up, D } = R, T = target(), E = R.E;
    if (document.activeElement !== $('#exT') && document.activeElement !== $('#exTu')) { $('#exT').value = S.ui.req.T; $('#exTu').value = S.ui.req.Tu; }
    const rD = T > 0 ? rangeFor(rt, T) : lowRange(rt), rU = T > 0 ? rangeFor(rtU, T) : lowRange(rtU), rB = Math.min(rD, rU);
    const hzLim = r => r > 0 && r >= dn.horizon * 0.995;
    const sub = r => r <= 0 ? '<span class="neg">this speed can’t be reached at any distance</span>' :
      (r >= D ? '<span class="pos">✔ covers your mission distance (' + fmtKm(D) + ')</span>' : '<span class="neg">✖ shorter than your mission distance (' + fmtKm(D) + ')</span>') +
      (hzLim(r) ? '<br>limited by the radio horizon (Earth curve), not by power: fly higher or raise the ground antenna for more' : '');
    const card = (cls, h, r, help) => '<div class="xcard ' + cls + '"><div class="k">' + h + tip(help) + '</div><div class="v">' + (r > 0 ? 'up to ' + fmtKm(r) : '—') + '</div><div class="s">' + sub(r) + '</div></div>';
    let h = '<div class="xcards">' + card('dn', '▼ Downlink · air → ground', rD, 'x.dl') + card('up', '▲ Uplink · ground → air', rU, 'x.ul') + card('both ' + (rB >= D ? 'ok' : 'down'), 'Both directions', rB, 'x.both') + '</div>';
    h += '<div class="xmission">At your mission distance of <b>' + fmtKm(D) + '</b> you can expect <b class="dnc">▼ ' + fmtRate(dn.net) + '</b> downlink and <b class="upc">▲ ' + fmtRate(up.net) + '</b> uplink' +
      (T > 0 ? (dn.net >= T && up.net >= T ? ' <span class="pos">✔ enough for ' + fmtRate(T) + '</span>' : ' <span class="neg">✖ not enough for ' + fmtRate(T) + '</span>') : '') + '.</div>';
    // what to change when the mission isn't met
    if (T > 0 && rB < D) {
      const fx = [];
      [['dn', S.air, S.ground, rD], ['up', S.ground, S.air, rU]].forEach(([k, tx, rx, r]) => {
        if (r >= D) return;
        const q = RF.requiredPower(tx, rx, E, D, T);
        fx.push(q.feasible ? 'Raise ' + uName(tx.role) + ' output power from ' + f1(tx.txPowerDbm) + ' dBm to <b>' + f1(q.dbm) + ' dBm (' + fmtPw(q.dbm) + ')</b>' + (q.dbm > 33 ? ', above most legal limits, so prefer a better antenna or cable instead' : '') + '.'
          : 'More power alone can’t give ' + fmtRate(T) + ' ' + (k === 'dn' ? 'downlink' : 'uplink') + ' at ' + fmtKm(D) + (dn.beyondHorizon ? ': the path is beyond the radio horizon, so raise the antenna or fly higher.' : '.'));
      });
      const bws = (RF.PROFILES[S.env.profile].bws || []).filter(b => b !== S.env.bwMHz);
      let best = null;
      bws.forEach(bw => {
        const Eb = Object.assign({}, E, { bwMHz: bw });
        const r = Math.min(rangeFor(RF.rangeTable(S.air, S.ground, Eb, R.scanMax), T), rangeFor(RF.rangeTable(S.ground, S.air, Eb, R.scanMax), T));
        if (!best || r > best.r) best = { bw, r };
      });
      if (best && best.r > rB) fx.push('Change the channel width from ' + bwName(S.env.bwMHz) + ' to <b>' + bwName(best.bw) + '</b> → ' + fmtRate(T) + ' up to <b>' + fmtKm(best.r) + '</b>' + (best.r >= D ? ' <span class="pos">✔ covers the mission</span>' : '') + '.');
      fx.push('Or reduce the mission: ' + fmtRate(T) + ' works up to <b>' + (rB > 0 ? fmtKm(rB) : 'no distance') + '</b> today, and at ' + fmtKm(D) + ' you get at least ' + fmtRate(Math.min(dn.net, up.net)) + ' in both directions.');
      fx.push('Higher-gain or tracking antennas, shorter or thicker cables and more height are checked one by one in <b>Diagnosis &amp; suggestions</b> on the Link Analysis tab.');
      h += '<div class="dg wrn" style="margin-top:12px"><div class="dgh"><b>CHANGE NEEDED</b><span>' + fmtRate(T) + ' doesn’t reach your ' + fmtKm(D) + ' mission distance</span></div><div class="dgf"><em>What you can change</em><ul>' + fx.map(x => '<li>' + x + '</li>').join('') + '</ul></div></div>';
    }
    $('#exRes').innerHTML = h;
    // speed ↔ distance table
    const list = speedList().filter(v => rangeFor(rt, v) > 0 || rangeFor(rtU, v) > 0);
    const km = m => m > 0 ? fmtKm(m) : '<span style="color:var(--dim2)">—</span>';
    let pick = -1; list.forEach((v, i) => { if (v >= T) pick = i; });
    $('#exTbl').innerHTML = '<tr><th>Speed you get' + tip('x.speed') + '</th><th>▼ Downlink up to</th><th>▲ Uplink up to</th><th>Both up to</th></tr>' +
      list.map((v, i) => { const a = rangeFor(rt, v), b = rangeFor(rtU, v); return '<tr class="' + (i === pick ? 'cur' : '') + '"><td>' + fmtRate(v) + '</td><td class="dn">' + km(a) + '</td><td class="up">' + km(b) + '</td><td>' + km(Math.min(a, b)) + '</td></tr>'; }).join('');
    const kmx = L => L.D;
    ch('chExp').set({
      xlog: true, xlabel: 'ground distance (m)', ylabel: 'Mbps', xunit: 'm', yunit: 'Mbps', marker: D, ymin: 0,
      yfmt: v => v < 1 ? (v * 1000).toFixed(1) + 'k' : v.toFixed(2),
      series: [
        { name: 'Downlink', color: '#c39bd3', step: true, pts: R.swDn.map(l => [kmx(l), l.net / 1e6]), fill: 'rgba(195,155,211,.12)' },
        { name: 'Uplink', color: '#7fbf9a', step: true, pts: R.swUp.map(l => [kmx(l), l.net / 1e6]) }
      ],
      hlines: T > 0 ? [{ y: T / 1e6, label: 'needed ' + fmtRate(T), color: '#d9b45f' }] : []
    });
  }
  ['exT', 'exTu'].forEach(id => $('#' + id).addEventListener('input', () => { S.ui.req.T = +$('#exT').value; S.ui.req.Tu = +$('#exTu').value; fillTarget(); fillReqInputs(); schedule(); }));

  /* ---------- link visualisation */
  function drawViz() {
    const L = R.dn, U = R.up, E = S.env;
    const W = 1100, H = 380, x0 = 110, x1 = 990, base = 320;
    const D = L.D, h1 = L.h1, h2 = L.h2, k = E.kFactor, f = E.freqMHz * 1e6;
    const F1mid = RF.fresnelRadius(D / 2, D / 2, f), bul = RF.earthBulge(D / 2, D / 2, k);
    const obsH = E.obstacle.enabled && E.obstacle.distKm * 1000 < D ? E.obstacle.heightM + RF.earthBulge(E.obstacle.distKm * 1000, D - E.obstacle.distKm * 1000, k) : 0;
    const top = Math.max(h1, h2, (h1 + h2) / 2 + F1mid, bul + 1, obsH);
    const vs = 230 / top;
    const X = x => x0 + x / D * (x1 - x0), Y = h => base - h * vs;
    const N = 120; let terr = `M0 ${base} L${x0} ${base}`, fz = [], fzl = [], f6 = [], f6l = [];
    for (let i = 0; i <= N; i++) {
      const x = D * i / N, b = RF.earthBulge(x, D - x, k), los = h1 + (h2 - h1) * x / D, r = RF.fresnelRadius(x, D - x, f);
      terr += ` L${X(x).toFixed(1)} ${Y(b).toFixed(1)}`;
      fz.push(`${X(x).toFixed(1)},${Y(los + r).toFixed(1)}`); fzl.unshift(`${X(x).toFixed(1)},${Y(los - r).toFixed(1)}`);
      f6.push(`${X(x).toFixed(1)},${Y(los + FR() * r).toFixed(1)}`); f6l.unshift(`${X(x).toFixed(1)},${Y(los - FR() * r).toFixed(1)}`);
    }
    terr += ` L${x1} ${base} L${W} ${base} L${W} ${H} L0 ${H} Z`;
    const col = s => s === 'ok' ? '#7fbf9a' : s === 'marginal' ? '#d9b45f' : '#d9706f';
    const gx = x0, gy = Y(h1), ax = x1, ay = Y(h2);
    const losPath = `M${gx} ${gy} L${ax} ${ay}`, losRev = `M${ax} ${ay - 0} L${gx} ${gy}`;
    const off = 5, ang = Math.atan2(ay - gy, ax - gx), ox = -Math.sin(ang) * off, oy = Math.cos(ang) * off;
    const dnPath = `M${ax + ox} ${ay + oy} L${gx + ox} ${gy + oy}`, upPath = `M${gx - ox} ${gy - oy} L${ax - ox} ${ay - oy}`;
    const pulses = (path, c, n, dur) => Array.from({ length: n }, (_, i) => `<circle r="3.2" fill="${c}"><animateMotion dur="${dur}s" begin="${(i * dur / n).toFixed(2)}s" repeatCount="indefinite" path="${path}"/></circle>`).join('');
    const cx = X(L.clearanceX || D / 2), clrY = Y(RF.earthBulge(L.clearanceX, D - L.clearanceX, k));
    let obs = '';
    if (E.obstacle.enabled && E.obstacle.distKm * 1000 < D) {
      const ox_ = X(E.obstacle.distKm * 1000), ob = RF.earthBulge(E.obstacle.distKm * 1000, D - E.obstacle.distKm * 1000, k);
      obs = `<path d="M${ox_ - 18} ${Y(ob)} L${ox_ - 6} ${Y(ob + E.obstacle.heightM)} L${ox_ + 6} ${Y(ob + E.obstacle.heightM)} L${ox_ + 18} ${Y(ob)} Z" fill="#2e2a22" stroke="#d9b45f" stroke-width="1.2"/>
        <text x="${ox_}" y="${Y(ob + E.obstacle.heightM) - 8}" class="vt" text-anchor="middle" fill="#d9b45f">OBSTACLE ${E.obstacle.heightM} m</text>`;
    }
    // drone glyph
    const drone = `<g transform="translate(${ax},${ay})">
      <circle r="34" fill="none" stroke="#c39bd3" stroke-opacity=".5"><animate attributeName="r" from="10" to="60" dur="2s" repeatCount="indefinite"/><animate attributeName="stroke-opacity" from=".8" to="0" dur="2s" repeatCount="indefinite"/></circle>
      <circle r="34" fill="none" stroke="#c39bd3" stroke-opacity=".5"><animate attributeName="r" from="10" to="60" dur="2s" begin="1s" repeatCount="indefinite"/><animate attributeName="stroke-opacity" from=".8" to="0" dur="2s" begin="1s" repeatCount="indefinite"/></circle>
      <g stroke="#c39bd3" stroke-width="2" fill="none">
        <line x1="-18" y1="-6" x2="18" y2="6"/><line x1="-18" y1="6" x2="18" y2="-6"/>
        <ellipse cx="-18" cy="-6" rx="9" ry="2.2"/><ellipse cx="18" cy="6" rx="9" ry="2.2"/><ellipse cx="-18" cy="6" rx="9" ry="2.2"/><ellipse cx="18" cy="-6" rx="9" ry="2.2"/>
        <rect x="-7" y="-4" width="14" height="8" rx="2" fill="#262030"/><line x1="0" y1="4" x2="0" y2="13"/>
      </g></g>`;
    const gcs = `<g>
      <line x1="${gx}" y1="${base}" x2="${gx}" y2="${gy}" stroke="#7fbf9a" stroke-width="2.5"/>
      <circle cx="${gx}" cy="${gy}" r="4.5" fill="#7fbf9a"/>
      <g transform="translate(${gx - 64},${base - 26})" stroke="#7fbf9a" fill="#18201b" stroke-width="1.5">
        <rect width="40" height="26" rx="2"/><rect x="6" y="6" width="16" height="8" fill="#2c3a31"/><line x1="26" y1="8" x2="34" y2="8"/><line x1="26" y1="14" x2="34" y2="14"/>
      </g>
      <path d="M${gx - 16} ${base} L${gx} ${base - 18} L${gx + 16} ${base}" stroke="#7fbf9a" fill="none" stroke-width="1.5"/>
    </g>`;
    // elevation arc
    const r = 46, el = Math.atan2(gy - ay, ax - gx);
    const arc = `<path d="M${gx + r} ${gy} A${r} ${r} 0 0 ${el > 0 ? 0 : 1} ${gx + r * Math.cos(el)} ${gy - r * Math.sin(el)}" stroke="#6cb6c9" fill="none" stroke-dasharray="2 2"/><text x="${gx + r + 6}" y="${gy - 6}" class="vt" fill="#9dcfdb">${f1(L.elG)}°</text>`;
    const st = (lbl, Lk, c, y) => `<g transform="translate(18,${y})"><circle cx="5" cy="-4" r="4" fill="${col(Lk.status)}"><animate attributeName="opacity" values="1;.35;1" dur="1.4s" repeatCount="indefinite"/></circle>
      <text x="16" y="0" class="vh" fill="${c}">${lbl}</text><text x="150" y="0" class="vh" fill="#fff">${fmtRate(Lk.net)}</text><text x="250" y="0" class="vt" fill="#8a94a1">${Lk.mcsName}${Lk.streams > 1 ? ' ×' + Lk.streams : ''} · SINR ${f1(Lk.sinrSel)} dB · margin ${sgn(Lk.margin)} dB</text></g>`;
    $('#viz').innerHTML = tc(`
      <defs>
        <filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
        <linearGradient id="earth" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#26312c"/><stop offset="1" stop-color="#121517"/></linearGradient>
        <linearGradient id="losg" x1="0" x2="1"><stop offset="0" stop-color="#7fbf9a"/><stop offset="1" stop-color="#c39bd3"/></linearGradient>
        <pattern id="pgrid" width="22" height="22" patternUnits="userSpaceOnUse"><path d="M22 0H0V22" fill="none" stroke="rgba(108,182,201,.06)"/></pattern>
        <style>.vt{font:500 11px 'JetBrains Mono',monospace}.vh{font:700 12px 'Inter',system-ui,sans-serif;letter-spacing:.08em}</style>
      </defs>
      <rect width="${W}" height="${H}" fill="url(#pgrid)"/>
      ${[0.25, 0.5, 0.75, 1].map(t => `<line x1="${x0}" x2="${x1}" y1="${Y(top * t)}" y2="${Y(top * t)}" stroke="rgba(108,182,201,.08)"/><text x="${x1 + 8}" y="${Y(top * t) + 4}" class="vt" fill="#5b6470">${(top * t).toFixed(top * t < 10 ? 1 : 0)} m</text>`).join('')}
      <polygon points="${fz.concat(fzl).join(' ')}" fill="rgba(108,182,201,.07)" stroke="rgba(108,182,201,.35)" stroke-width="1"/>
      <polygon points="${f6.concat(f6l).join(' ')}" fill="rgba(195,155,211,.08)" stroke="rgba(195,155,211,.5)" stroke-width="1" stroke-dasharray="4 3"/>
      <path d="${terr}" fill="url(#earth)" stroke="#7fbf9a" stroke-opacity=".5"/>
      ${obs}
      <path d="${losPath}" stroke="url(#losg)" stroke-width="1.6" opacity=".9"/>
      <path d="${dnPath}" stroke="${col(L.status)}" stroke-width="1" stroke-dasharray="6 8" opacity=".7"><animate attributeName="stroke-dashoffset" from="0" to="-28" dur="1s" repeatCount="indefinite"/></path>
      <path d="${upPath}" stroke="${col(U.status)}" stroke-width="1" stroke-dasharray="6 8" opacity=".7"><animate attributeName="stroke-dashoffset" from="0" to="-28" dur="1s" repeatCount="indefinite"/></path>
      ${L.status !== 'down' ? pulses(dnPath, '#c39bd3', 4, 2.4) : ''}${U.status !== 'down' ? pulses(upPath, '#7fbf9a', 3, 2.8) : ''}
      ${isFinite(L.clearance) ? `<line x1="${cx}" x2="${cx}" y1="${clrY}" y2="${Y(h1 + (h2 - h1) * L.clearanceX / D)}" stroke="${L.clearance >= FR() ? '#7fbf9a' : L.clearance >= 0 ? '#d9b45f' : '#d9706f'}" stroke-dasharray="2 2"/>
      <text x="${cx + 6}" y="${(clrY + Y(h1 + (h2 - h1) * L.clearanceX / D)) / 2}" class="vt" fill="#d9b45f">min clearance ${(L.clearance * 100).toFixed(0)} % F1</text>` : ''}
      ${arc}${gcs}${drone}
      <text x="${gx - 64}" y="${base + 20}" class="vh" fill="#7fbf9a">${esc(S.ground.name).toUpperCase().slice(0, 22)}</text>
      <text x="${gx - 64}" y="${base + 36}" class="vt" fill="#8a94a1">ant ${f1(h1)} m AGL · ${f1(S.ground.txPowerDbm)} dBm</text>
      <text x="${ax - 10}" y="${ay - 40}" class="vh" fill="#c39bd3" text-anchor="end">${esc(S.air.name).toUpperCase().slice(0, 22)}</text>
      <text x="${ax - 10}" y="${ay - 26}" class="vt" fill="#8a94a1" text-anchor="end">${f1(h2)} m AGL · ${f1(S.air.txPowerDbm)} dBm${S.air.moving ? ' · ' + f1(S.air.speed * 3.6) + ' km/h' : ''}</text>
      <text x="${(gx + ax) / 2}" y="${(gy + ay) / 2 - 12}" class="vt" fill="#9dcfdb" text-anchor="middle" transform="rotate(${(ang * 180 / Math.PI).toFixed(2)} ${(gx + ax) / 2} ${(gy + ay) / 2})">slant ${fmtM1(L.slant)} · FSPL ${f1(L.fspl)} dB @ ${E.freqMHz} MHz</text>
      <line x1="${x0}" x2="${x1}" y1="${base + 50}" y2="${base + 50}" stroke="#6cb6c9" stroke-opacity=".5" marker-end=""/>
      <line x1="${x0}" x2="${x0}" y1="${base + 44}" y2="${base + 56}" stroke="#6cb6c9"/><line x1="${x1}" x2="${x1}" y1="${base + 44}" y2="${base + 56}" stroke="#6cb6c9"/>
      <text x="${(x0 + x1) / 2}" y="${base + 46}" class="vh" fill="#6cb6c9" text-anchor="middle">${fmtKm(D)}</text>
      ${st('▼ DOWNLINK', L, '#c39bd3', 26)}${st('▲ UPLINK', U, '#7fbf9a', 46)}
      ${L.beyondHorizon ? `<text x="${W / 2}" y="90" class="vh" fill="#d9706f" text-anchor="middle" font-size="18">⚠ BEYOND RADIO HORIZON (${fmtKm(L.horizon)})</text>` : ''}`);
    $('#vizNote').textContent = `vertical ×${((x1 - x0) / D / vs).toPrecision(2) === '0' ? '—' : (vs / ((x1 - x0) / D)).toFixed(0)} exaggeration`;
  }

  /* ---------- polar range map */
  let polarAnim = null;
  function drawPolar() {
    const cv = $('#polar'), dpr = devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
    if (!W) return;
    cv.width = W * dpr; cv.height = H * dpr;
    const c = themeCtx(cv.getContext('2d'));
    const dir = S.ui.mapDir, rt = dir === 'dn' ? R.rt : R.rtU;
    const steps = []; let lastR = -1;
    for (let i = 0; i < rt.length; i++) steps.push({ name: rt[i].name, mod: rt[i].mod, net: rt[i].net, r: rt[i].rDiv });
    if (rt[0] && rt[0].rSm !== null) for (let i = 0; i < rt.length; i++) if (rt[i].rSm > 0) steps.push({ name: rt[i].name + '×' + rt[i].Ns, mod: rt[i].mod, net: rt[i].net * rt[i].Ns, r: rt[i].rSm });
    steps.sort((a, b) => b.r - a.r);
    const vis = steps.filter(s => s.r > 0);
    const maxR = Math.max(R.D * 1.1, ...(vis.map(s => s.r)), 100);
    const cx = W * 0.42, cy = H / 2, rad = Math.min(cx, cy) - 26, sc = rad / maxR;
    const hue = t => `hsl(${(290 - 150 * t)},35%,66%)`;
    let t0 = performance.now();
    cancelAnimationFrame(polarAnim);
    const frame = now => {
      c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
      // grid
      c.strokeStyle = 'rgba(108,182,201,.1)'; c.lineWidth = 1;
      for (let a = 0; a < 12; a++) { c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.cos(a * Math.PI / 6) * rad, cy + Math.sin(a * Math.PI / 6) * rad); c.stroke(); }
      const nv = vis.length;
      vis.forEach((s, i) => {
        const t = nv > 1 ? i / (nv - 1) : 1;
        c.beginPath(); c.arc(cx, cy, s.r * sc, 0, 7);
        c.fillStyle = hue(t).replace('60%)', '55%,0.10)').replace('hsl', 'hsla'); c.fill();
        c.strokeStyle = hue(t); c.lineWidth = 1.4;  c.stroke(); c.shadowBlur = 0;
      });
      // horizon
      if (R.dn.horizon * sc < rad * 1.5) { c.setLineDash([6, 5]); c.strokeStyle = 'rgba(217,112,111,.7)'; c.beginPath(); c.arc(cx, cy, R.dn.horizon * sc, 0, 7); c.stroke(); c.setLineDash([]); }
      // sweep
      const a = ((now - t0) / 2600) * Math.PI * 2;
      const g = c.createConicGradient ? c.createConicGradient(a - 0.6, cx, cy) : null;
      if (g) { g.addColorStop(0, 'rgba(108,182,201,0)'); g.addColorStop(0.095, 'rgba(108,182,201,.22)'); g.addColorStop(0.1, 'rgba(108,182,201,0)'); c.fillStyle = g; c.beginPath(); c.arc(cx, cy, rad, 0, 7); c.fill(); }
      // scale
      c.font = '10px JetBrains Mono'; c.fillStyle = '#5b6470'; c.textAlign = 'center';
      [0.25, 0.5, 0.75, 1].forEach(t => { c.fillText(fmtKm(maxR * t), cx, cy - maxR * t * sc - 4); });
      // GCS
      c.fillStyle = '#7fbf9a';  c.beginPath(); c.arc(cx, cy, 5, 0, 7); c.fill();
      // aircraft
      const pa = -Math.PI / 4, px = cx + Math.cos(pa) * R.D * sc, py = cy + Math.sin(pa) * R.D * sc;
      c.fillStyle = '#c39bd3'; c.shadowColor = '#c39bd3'; c.beginPath(); c.arc(px, py, 5 + Math.sin(now / 200) * 1.5, 0, 7); c.fill(); c.shadowBlur = 0;
      c.strokeStyle = 'rgba(195,155,211,.5)'; c.setLineDash([3, 3]); c.beginPath(); c.moveTo(cx, cy); c.lineTo(px, py); c.stroke(); c.setLineDash([]);
      c.fillStyle = '#fff'; c.textAlign = 'left'; c.fillText(`${esc(S.air.name)} · ${fmtKm(R.D)}`, px + 10, py - 6);
      // legend
      const lx = W * 0.78, ly0 = Math.max(24, cy - vis.length * 11);
      c.font = '600 11px JetBrains Mono'; c.fillStyle = '#8a94a1'; c.fillText(dir === 'dn' ? 'DOWNLINK A→G' : 'UPLINK G→A', lx - 40, ly0 - 12);
      vis.slice().reverse().forEach((s, j) => {
        const i = vis.length - 1 - j, t = nv > 1 ? i / (nv - 1) : 1, y = ly0 + j * 22 + 8;
        c.fillStyle = hue(t); c.fillRect(lx - 40, y - 8, 14, 10);
        c.fillStyle = '#e3e7ec'; c.fillText(`${fmtRate(s.net).padStart(11)}  ≤ ${fmtKm(s.r)}`, lx - 20, y);
        c.fillStyle = '#5b6470'; c.fillText(s.name, lx + 175, y);
      });
      if (!vis.length) { c.fillStyle = '#d9706f'; c.font = '600 14px Inter'; c.textAlign = 'center'; c.fillText('LINK DOES NOT CLOSE AT ANY DISTANCE', cx, cy - 20); }
      if (S.ui.tab === 'map') polarAnim = requestAnimationFrame(frame);
    };
    polarAnim = requestAnimationFrame(frame);
    // SNR chart
    const sw = dir === 'dn' ? R.swDn : R.swUp, tb = sw[0].table;
    ch('chSnr').set({
      xlog: true, xlabel: 'ground distance (m)', ylabel: 'SINR dB', xunit: 'm', yunit: 'dB', marker: R.D,
      ymin: Math.min(-5, tb[0] ? tb[0].snr - 10 : -5),
      series: [{ name: 'SINR (diversity)', color: dir === 'dn' ? '#c39bd3' : '#7fbf9a', pts: sw.map(l => [l.D, l.sinrDiv]) }]
        .concat(sw[0].sm ? [{ name: 'MIMO stream SINR', color: '#8fa8d8', pts: sw.map(l => [l.D, l.sm ? l.sm.minSinr : NaN]) }] : []),
      hlines: tb.map((t, i) => ({ y: t.snr + (t.useImpl ? S.env.implMargin : 0), label: `${t.name} ${t.mod}`, color: `hsla(${330 - 150 * i / Math.max(tb.length - 1, 1)},100%,60%,.55)` }))
    });
  }
  $('#mapDir').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; S.ui.mapDir = b.dataset.d; [...$('#mapDir').children].forEach(x => x.classList.toggle('on', x === b)); drawPolar(); });

  /* ---------- required power */
  let reqT = null;
  function scheduleReq() { clearTimeout(reqT); reqT = setTimeout(renderReq, 120); }
  ['rqT', 'rqTu', 'rqD', 'rqF', 'rqDir'].forEach(id => $('#' + id).addEventListener('input', () => {
    const q = S.ui.req; q.T = +$('#rqT').value; q.Tu = +$('#rqTu').value; q.D = +$('#rqD').value / 1000; q.F = +$('#rqF').value; q.dir = $('#rqDir').value; save(); scheduleReq(); fillTarget(); schedule();
  }));
  function fillTarget() { $('#vT').value = S.ui.req.T; $('#vTu').value = S.ui.req.Tu; }
  ['vT', 'vTu'].forEach(id => $('#' + id).addEventListener('input', () => { S.ui.req.T = +$('#vT').value; S.ui.req.Tu = +$('#vTu').value; fillReqInputs(); schedule(); }));
  function fillReqInputs() { const q = S.ui.req; $('#rqT').value = q.T; $('#rqTu').value = q.Tu; $('#rqD').value = Math.round(q.D * 10000) / 10; $('#rqF').value = q.F; $('#rqDir').value = q.dir; }
  function renderReq() {
    const q = S.ui.req, target = q.T * q.Tu, D = Math.max(q.D, 0.02) * 1000;
    const E = Object.assign(env(), { fadeMargin: q.F });
    const dirs = [];
    if (q.dir !== 'up') dirs.push({ key: 'dn', name: '▼ DOWNLINK · AIR UNIT TX POWER', tx: S.air, rx: S.ground, c: '#c39bd3' });
    if (q.dir !== 'dn') dirs.push({ key: 'up', name: '▲ UPLINK · GROUND UNIT TX POWER', tx: S.ground, rx: S.air, c: '#7fbf9a' });
    let html = '';
    dirs.forEach(d => {
      const r = RF.requiredPower(d.tx, d.rx, E, D, target);
      if (!r.feasible) {
        html += `<div class="resCard bad"><h3 style="color:${d.c}">${d.name}</h3><div class="pw">NOT ACHIEVABLE ≤ 60 dBm</div>
          <div class="hint" style="margin-top:8px">${fmtRate(target)} at ${fmtKm(D)} can’t be reached in a ${S.env.bwMHz} MHz channel even at 1 kW. Try a wider bandwidth (table below), higher-gain or tracking antennas, shorter cables, a lower fade margin, or a shorter distance. ${RF.computeLink(d.tx, d.rx, E, D).beyondHorizon ? '<b style="color:#d9706f">The path is beyond the radio horizon: raise the antennas.</b>' : ''}</div></div>`;
        return;
      }
      const L = r.link, n = L.ports.nt;
      const head = r.dbm - d.tx.txPowerDbm;
      html += `<div class="resCard"><h3 style="color:${d.c}">${d.name}</h3>
        <div class="pw">${r.atFloor ? '≤ ' : ''}${f1(r.dbm)}<small> dBm · ${fmtPw(r.dbm)}</small></div>
        <div class="kv">
          <span>Setting applies to${tip('q.applies')}</span><span>${d.tx.powerSpec === 'total' && n > 1 ? 'TOTAL across ' + n + ' ports' : n > 1 ? 'EACH of ' + n + ' ports' : 'single port'}</span>
          <span>Power per port${tip('q.pp')}</span><span>${f1(L.ports.pmwDbm)} dBm (${fmtPw(L.ports.pmwDbm)})</span>
          <span>Resulting EIRP${tip('q.eirp')}</span><span>${f1(L.eirp)} dBm (${fmtPw(L.eirp)})</span>
          <span>Rate step used${tip('q.step')}</span><span>${L.mcsName}${L.streams > 1 ? ' ×' + L.streams : ''}</span>
          <span>Net / PHY throughput${tip('q.net')}</span><span>${fmtRate(L.net)} / ${fmtRate(L.phy)}</span>
          <span>SINR · margin${tip('q.sinr')}</span><span>${f1(L.sinrSel)} dB · ${sgn(L.margin)} dB (fade ${q.F} dB held)</span>
          <span>Unit’s configured power${tip('q.cfg')}</span><span style="color:${head > 0 ? '#d9706f' : '#7fbf9a'}">${f1(d.tx.txPowerDbm)} dBm → ${head > 0 ? 'needs +' + f1(head) + ' dB MORE' : f1(-head) + ' dB headroom'}</span>
        </div></div>`;
    });
    $('#rqRes').innerHTML = html;
    // bandwidth table
    const bws = RF.PROFILES[S.env.profile].bws || [S.env.bwMHz];
    let t = `<tr><th>Channel BW</th>${dirs.map(d => `<th>${d.key === 'dn' ? 'Air TX' : 'GCS TX'} req.</th><th>rate step</th>`).join('')}</tr>`;
    bws.forEach(bw => {
      const Eb = Object.assign({}, E, { bwMHz: bw });
      t += `<tr class="${bw === S.env.bwMHz ? 'cur' : ''}"><td>${bw < 1 ? bw * 1000 + ' kHz' : bw + ' MHz'}</td>` + dirs.map(d => {
        const r = RF.requiredPower(d.tx, d.rx, Eb, D, target);
        return r.feasible ? `<td class="${d.key}">${f1(r.dbm)} dBm · ${fmtPw(r.dbm)}</td><td>${r.link.mcsName.split(' · ')[0]}${r.link.streams > 1 ? '×' + r.link.streams : ''}</td>` : `<td class="neg">not achievable</td><td>—</td>`;
      }).join('') + '</tr>';
    });
    $('#rqBw').innerHTML = t;
    // power vs distance
    const maxD = Math.max(D * 3, 2000), grid = RF.distanceGrid(maxD, 36).filter(x => x > 50);
    ch('chReq').set({
      xlog: true, xlabel: 'ground distance (m)', ylabel: 'required TX dBm', xunit: 'm', yunit: 'dBm', marker: D,
      series: dirs.map(d => ({ name: d.key === 'dn' ? 'Air TX' : 'GCS TX', color: d.c, pts: grid.map(x => { const r = RF.requiredPower(d.tx, d.rx, E, x, target); return [x, r.feasible ? r.dbm : NaN]; }) })),
      hlines: dirs.map(d => ({ y: d.tx.txPowerDbm, label: `${d.key === 'dn' ? 'Air' : 'GCS'} configured ${f1(d.tx.txPowerDbm)} dBm`, color: d.c }))
    });
  }

  /* ---------- cable & antenna tab */
  function renderCable() {
    const f = S.env.freqMHz;
    if (!$('#ccType').options.length) {
      $('#ccType').innerHTML = Object.entries(RF.CABLES).filter(([k, c]) => c.t).map(([k, c]) => `<option value="${k}">${c.label}</option>`).join('');
      $('#ccType').value = 'LMR-400';
      ['ccType', 'ccLen', 'ccF'].forEach(id => $('#' + id).addEventListener('input', renderCable));
    }
    if (!$('#ccF').value) $('#ccF').value = f;
    const cf = +$('#ccF').value || f, len = +$('#ccLen').value || 0, ty = $('#ccType').value;
    const c = RF.cableLoss({ cableType: ty, cableLenM: len }, cf);
    const pin = 30, pout = pin - c.totalDb;
    $('#ccOut').innerHTML = `<span>Attenuation</span><span>${f2(c.perM)} dB/m · ${f2(c.perM * 30.48)} dB/100 ft</span><span>Cable loss (${len} m)</span><span style="color:#d9b45f;font-weight:700">${f2(c.cableDb)} dB</span>
      <span>Power remaining</span><span>${(Math.pow(10, -c.cableDb / 10) * 100).toFixed(1)} %  (1 W in → ${fmtPw(pout)} out)</span>`;
    $('#ccHdr').textContent = `${len} m @ ${cf} MHz`;
    $('#ccTbl').innerHTML = `<tr><th>Cable</th><th>dB/m</th><th>Loss</th><th>% delivered</th></tr>` + Object.entries(RF.CABLES).filter(([k, x]) => x.t).map(([k, x]) => {
      const l = RF.cableLoss({ cableType: k, cableLenM: len }, cf); return `<tr class="${k === ty ? 'cur' : ''}"><td>${x.label}</td><td>${f2(l.perM)}</td><td>${f2(l.cableDb)} dB</td><td>${(Math.pow(10, -l.cableDb / 10) * 100).toFixed(1)} %</td></tr>`;
    }).join('');
    const fr = []; for (let i = 0; i <= 80; i++) fr.push(30 * Math.pow(6000 / 30, i / 80));
    const pal = ['#c39bd3', '#d98aa6', '#d9b45f', '#7fbf9a', '#6cb6c9', '#8fa8d8', '#d9706f', '#b8bcd8', '#9dcfdb'];
    ch('chCable').set({
      xlog: true, xlabel: 'frequency (MHz)', ylabel: 'dB / m', xunit: 'MHz', yunit: 'dB/m', marker: cf, ymin: 0,
      series: Object.entries(RF.CABLES).filter(([k, x]) => x.t).map(([k, x], i) => ({ name: k, color: pal[i % pal.length], width: k === ty ? 3 : 1.4, pts: fr.map(fq => [fq, RF.cableLoss({ cableType: k, cableLenM: 1 }, fq).perM]) }))
    });
    // antenna patterns
    const els = []; for (let e = -90; e <= 90; e += 1) els.push(e);
    const ser = [];
    ['air', 'ground'].forEach(u => RF.activePorts(S[u]).forEach((p, i) => ser.push({ name: `${u === 'air' ? 'Air' : 'GCS'} P${i + 1} ${RF.ANTENNAS[p.antKey] ? RF.ANTENNAS[p.antKey].label : ''}`, color: u === 'air' ? ['#c39bd3', '#dbb8e6', '#a77bc0', '#d690b0'][i] : ['#7fbf9a', '#b5dcc4', '#5fa880', '#9ccf7f'][i], pts: els.map(e => [e, RF.antennaGain(p, e)]) })));
    ch('chAnt').set({ xlabel: 'elevation toward peer (°)', ylabel: 'gain dBi', xunit: '°', yunit: 'dBi', marker: R.dn.elG, series: ser, hlines: [{ y: 0, label: 'isotropic', color: 'rgba(108,182,201,.35)' }] });
    // port table
    let t = `<tr><th>Port</th><th>Antenna</th><th>Gain→peer</th><th>Cable</th><th>Cable dB</th><th>Conn. dB</th><th>Total feed</th></tr>`;
    ['air', 'ground'].forEach(u => RF.activePorts(S[u]).forEach((p, i) => {
      const l = RF.cableLoss(p, f), el = u === 'air' ? R.dn.elA : R.dn.elG;
      t += `<tr><td class="${u === 'air' ? 'dn' : 'up'}">${u === 'air' ? 'Air' : 'GCS'} P${i + 1}</td><td>${RF.ANTENNAS[p.antKey] ? RF.ANTENNAS[p.antKey].label : 'custom'} · ${p.pol}</td><td>${f1(RF.antennaGain(p, el))} dBi</td><td>${p.cableType === 'none' ? '—' : p.cableType + ' · ' + p.cableLenM + ' m'}</td><td>${f2(l.cableDb)}</td><td>${f2(l.connDb)}</td><td class="amb">${f2(l.totalDb)} dB</td></tr>`;
    }));
    $('#portTbl').innerHTML = t;
  }

  /* ---------- theory */
  /* ======================================================= FREQUENCY BANDS: ISM (ITU) and licence-exempt (India)
     ISM     = designated for industrial, scientific and medical applications by ITU Radio Regulations No. 5.138 / 5.150
               (text reproduced in India's National Frequency Allocation Plan NFAP-2025). India is in ITU Region 3.
     Exempt  = exempted from licensing in India, as listed in NFAP-2025 Annexure-1 (gazette notification numbers as listed there),
               plus GSR 47(E) of 20.01.2026 for the lower 6 GHz band.
     eirp/tx = power limits used for the automatic check, only where the notification text was read (dBm). */
  const ITU_ISM = [
    { lo: 6.765, hi: 6.795, rr: '5.138', note: 'Special authorisation needed' },
    { lo: 13.553, hi: 13.567, rr: '5.150' }, { lo: 26.957, hi: 27.283, rr: '5.150' }, { lo: 40.66, hi: 40.70, rr: '5.150' },
    { lo: 433.05, hi: 434.79, rr: '5.138', note: 'Region 1 only, so not ISM in India (Region 3)' },
    { lo: 902, hi: 928, rr: '5.150', note: 'Region 2 (Americas) only, so not ISM in India' },
    { lo: 2400, hi: 2500, rr: '5.150' }, { lo: 5725, hi: 5875, rr: '5.150' }, { lo: 24000, hi: 24250, rr: '5.150' },
    { lo: 61000, hi: 61500, rr: '5.138', note: 'Special authorisation needed' }, { lo: 122000, hi: 123000, rr: '5.138', note: 'Special authorisation needed' }, { lo: 244000, hi: 246000, rr: '5.138', note: 'Special authorisation needed' }
  ];
  // India: licence-exempt and licensed bands relevant to telemetry / data links
  const IN_BANDS = [
    { lo: 13.553, hi: 13.567, ex: 'yes', gsr: 'GSR 884(E), 04.11.2010', use: 'RFID / NFC' },
    { lo: 26.957, hi: 27.283, ex: 'yes', gsr: 'GSR 533(E), 12.08.2005 · GSR 35(E), 10.01.2007', use: 'Citizen band, remote control' },
    { lo: 40.66, hi: 40.70, ex: 'no', gsr: 'Not in the NFAP-2025 licence-exempt list', use: 'ITU ISM band, but a WPC licence is needed in India' },
    { lo: 433.05, hi: 434.79, ex: 'yes', gsr: 'GSR 347(E), 09.05.2022', use: 'Low-power telemetry, remote control, sensors' },
    { lo: 865, hi: 868, ex: 'yes', gsr: 'GSR 853(E), 10.12.2021', use: 'LoRa / LoRaWAN (IN865), RFID, long-range low-rate telemetry' },
    { lo: 902, hi: 928, ex: 'no', gsr: 'Not in the NFAP-2025 licence-exempt list', use: 'US 915 MHz ISM radios are not licence-exempt in India; use 865–868 MHz' },
    { lo: 1350, hi: 1400, ex: 'no', gsr: 'NFAP-2025 allocation: RADIOLOCATION (IND 13)', use: 'L-band telemetry/video radios need a WPC licence' },
    { lo: 1427, hi: 1518, ex: 'no', gsr: 'NFAP-2025 allocation: FIXED, MOBILE, BROADCASTING; parts identified for IMT (IND 16)', use: 'L-band data links need a WPC licence' },
    { lo: 2200, hi: 2300, ex: 'no', gsr: 'NFAP-2025 allocation: SPACE OPERATION, EESS, FIXED, MOBILE, SPACE RESEARCH (IND 15)', use: 'S-band telemetry needs a WPC licence' },
    { lo: 2400, hi: 2483.5, ex: 'yes', gsr: 'GSR 45(E), 28.01.2005 (also SRD rules GSR 1047(E), 18.10.2018)', use: 'Wi-Fi, Bluetooth, drone video and telemetry', lim: '1 W transmitter power, 4 W EIRP', eirp: 36, tx: 30 },
    { lo: 2483.5, hi: 2500, ex: 'part', gsr: 'GSR 1047(E), 18.10.2018 · GSR 271(E), 09.05.2024 (short-range devices only)', use: 'ITU ISM band, but only very-low-power short-range devices are exempt' },
    { lo: 5150, hi: 5250, ex: 'yes', gsr: 'GSR 1048(E), 18.10.2018', use: 'Wi-Fi / radio LAN', lim: 'APs 30 dBm conducted (≤ 6 dBi antenna), 17 dBm/MHz', eirp: 36, tx: 30 },
    { lo: 5250, hi: 5350, ex: 'yes', gsr: 'GSR 1048(E), 18.10.2018', use: 'Wi-Fi / radio LAN', lim: '24 dBm or 11 + 10·log B, 11 dBm/MHz, DFS/TPC', eirp: 30, tx: 24 },
    { lo: 5470, hi: 5725, ex: 'yes', gsr: 'GSR 1048(E), 18.10.2018', use: 'Wi-Fi / radio LAN', lim: '24 dBm or 11 + 10·log B, 11 dBm/MHz, DFS/TPC', eirp: 30, tx: 24 },
    { lo: 5725, hi: 5875, ex: 'yes', gsr: 'GSR 1048(E), 18.10.2018 (also SRD rules GSR 1047(E))', use: 'Wi-Fi, point-to-point links, drone video', lim: '30 dBm conducted (≤ 6 dBi antenna), 30 dBm / 500 kHz', eirp: 36, tx: 30 },
    { lo: 5925, hi: 6425, ex: 'yes', gsr: 'GSR 47(E), 20.01.2026', use: 'Wi-Fi 6E / 7', lim: 'Indoor 30 dBm EIRP; outdoor very-low-power 14 dBm EIRP', eirp: 14, note: 'Communication with drones (UAS) is not permitted in this band' , noUas: true },
    { lo: 24000, hi: 24250, ex: 'yes', gsr: 'GSR 1047(E), 18.10.2018 (short-range devices)', use: 'Short-range devices, sensors' },
    { lo: 61000, hi: 61500, ex: 'yes', gsr: 'GSR 1047(E), 18.10.2018 (short-range devices)', use: 'Short-range devices' },
    { lo: 76000, hi: 77000, ex: 'yes', gsr: 'GSR 699(E), 16.09.2015', use: 'Vehicle radar' }
  ];
  const kz = x => Math.round(x * 1e6) / 1e3, fmtF = x => x < 30 ? kz(x) + ' kHz' : x >= 10000 ? (x / 1000) + ' GHz' : (+x.toFixed(3)) + ' MHz';
  const fmtBand = (lo, hi) => lo < 30 ? kz(lo) + '–' + kz(hi) + ' kHz' : lo >= 10000 ? (lo / 1000) + '–' + (hi / 1000) + ' GHz' : lo + '–' + hi + ' MHz';
  const EX = { yes: ['pos', 'Licence-exempt'], part: ['amb', 'Partly (SRD only)'], no: ['neg', 'Licence needed'] };
  /** Split a frequency range (MHz) into pieces by ISM status (ITU, as it applies in India / Region 3) and India licence status. */
  const ISM_IN = ITU_ISM.filter(b => !b.note || /special/i.test(b.note));
  function classifyRange(lo, hi) {
    lo = +lo; hi = +hi; if (!(hi >= lo)) [lo, hi] = [hi, lo];
    const at = m => { const ism = ISM_IN.find(x => m >= x.lo && m <= x.hi), ins = IN_BANDS.filter(x => m >= x.lo && m <= x.hi);
      const ex = ins.some(x => x.ex === 'yes') ? 'yes' : ins.some(x => x.ex === 'part') ? 'part' : 'no'; return { ism, ex, gsr: (ins.find(x => x.ex === ex) || {}).gsr }; };
    if (hi === lo) return [Object.assign({ lo, hi }, at(lo))];
    const pts = new Set([lo, hi]);
    ISM_IN.concat(IN_BANDS).forEach(b => [b.lo, b.hi].forEach(x => { if (x > lo && x < hi) pts.add(x); }));
    const xs = [...pts].sort((a, b) => a - b), seg = [];
    for (let i = 0; i < xs.length - 1; i++) {
      const c = at((xs[i] + xs[i + 1]) / 2), key = (c.ism ? c.ism.rr + c.ism.lo : '-') + '|' + c.ex;
      const last = seg[seg.length - 1];
      if (last && last.key === key) last.hi = xs[i + 1]; else seg.push(Object.assign({ lo: xs[i], hi: xs[i + 1], key }, c));
    }
    return seg;
  }
  const fmtR = (lo, hi) => lo === hi ? fmtF(+lo.toFixed(4)) : fmtBand(+(+lo).toFixed(4), +(+hi).toFixed(4));
  const EXS = { yes: '<span class="pos">licence-exempt</span>', part: '<span class="amb">exempt for very-low-power SRD only</span>', no: '<span class="neg">licence needed</span>' };
  /** HTML summary: ISM / non-ISM / mixed, with the sub-ranges when it is mixed */
  function rangeHtml(lo, hi, label) {
    if (!isFinite(+lo) || !isFinite(+hi)) return '';
    const seg = classifyRange(lo, hi), nI = seg.filter(x => x.ism).length;
    const all = nI === seg.length, none = nI === 0, exAll = seg.every(x => x.ex === seg[0].ex);
    const v = all ? '<span class="tagp pos">ISM</span>' : none ? '<span class="tagp neg">Non-ISM</span>' : '<span class="tagp amb">Mixed: ISM + non-ISM</span>';
    const one = seg.length === 1;
    return '<div class="rclass"><div class="rch">' + label + ' <b>' + fmtR(+lo, +hi) + '</b> ' + v + (one ? ' · India: ' + EXS[seg[0].ex] + (seg[0].ism ? ' · ITU RR No. ' + seg[0].ism.rr : '') : '') + '</div>' +
      (one ? '' : '<ul>' + seg.map(x => '<li><b>' + fmtR(x.lo, x.hi) + '</b>: ' + (x.ism ? '<span class="pos">ISM</span> (RR ' + x.ism.rr + ')' : '<span class="neg">non-ISM</span>') + ' · India: ' + EXS[x.ex] + '</li>').join('') + '</ul>') + '</div>';
  }
  function bandStatus(f) {
    const ism = ITU_ISM.find(b => f >= b.lo && f <= b.hi);
    const ismIndia = ism && !ism.note ? ism : (ism && /special/i.test(ism.note) ? ism : null);
    const ins = IN_BANDS.filter(b => f >= b.lo && f <= b.hi);
    const inb = ins.find(b => b.ex === 'yes') || ins.find(b => b.ex === 'part') || ins[0] || null;
    return { ism, ismIndia, inb };
  }
  function renderIndia() {
    if (!R) return;
    const f = S.env.freqMHz, { ism, ismIndia, inb } = bandStatus(f);
    const ismTxt = ismIndia ? 'ISM band (ITU RR No. ' + ismIndia.rr + ': ' + fmtBand(ismIndia.lo, ismIndia.hi) + ')' + (ismIndia.note ? ', ' + ismIndia.note.toLowerCase() : '') : ism ? 'NOT an ISM band in India (' + ism.note + ')' : 'NOT an ISM band (not listed in ITU RR No. 5.138 or 5.150)';
    const exTxt = !inb ? 'not in the NFAP-2025 licence-exempt list, so a WPC licence (frequency assignment) is needed' : inb.ex === 'yes' ? 'licence-exempt in India under ' + inb.gsr : inb.ex === 'part' ? 'licence-exempt only for very-low-power short-range devices (' + inb.gsr + ')' : 'licensed: ' + inb.gsr + '. A WPC licence is needed';
    const ok = inb && inb.ex === 'yes';
    let lim = '';
    if (ok && inb.eirp != null) {
      lim = '<ul>' + [['air', R.dn], ['ground', R.up]].map(([u, L]) => { const e = L.eirp <= inb.eirp + 0.05, t = !inb.tx || L.ports.pmwDbm <= inb.tx + 0.05;
        return '<li>' + uName(u) + ': EIRP <b>' + f1(L.eirp) + ' dBm</b> ' + (e ? '<span class="pos">✔ ≤ ' + inb.eirp + ' dBm</span>' : '<span class="neg">✖ ' + f1(L.eirp - inb.eirp) + ' dB over ' + inb.eirp + ' dBm</span>') + ' · per port ' + f1(L.ports.pmwDbm) + ' dBm ' + (inb.tx ? (t ? '<span class="pos">✔ ≤ ' + inb.tx + ' dBm</span>' : '<span class="neg">✖ over ' + inb.tx + ' dBm</span>') : '') + '</li>'; }).join('') + '</ul>';
    }
    const proof = 'The radio operates at ' + f + ' MHz. ' + (ismIndia ? 'This frequency lies in ' + fmtBand(ismIndia.lo, ismIndia.hi) + ', designated for industrial, scientific and medical (ISM) applications by ITU Radio Regulations No. ' + ismIndia.rr + ' (reproduced in India’s National Frequency Allocation Plan, NFAP-2025). ' : 'This frequency is not within any band designated for ISM applications in ITU Radio Regulations Nos. 5.138 and 5.150 for ITU Region 3 (India). ') +
      (inb ? (inb.ex === 'yes' ? 'In India the band ' + fmtBand(inb.lo, inb.hi) + ' is exempted from licensing requirement under ' + inb.gsr + ', as listed in Annexure-1 of NFAP-2025' + (inb.lim ? ', subject to the conditions of that notification (' + inb.lim + ')' : ', subject to the conditions of that notification') + '.' : inb.ex === 'part' ? 'In India the band ' + fmtBand(inb.lo, inb.hi) + ' is exempted only for very-low-power short-range devices under ' + inb.gsr + '.' : 'In India the band ' + fmtBand(inb.lo, inb.hi) + ' is not licence-exempt (' + inb.gsr + '); operation requires a frequency assignment from the WPC Wing, DoT.') : 'In India this frequency is not listed as licence-exempt in Annexure-1 of NFAP-2025; operation requires a frequency assignment from the WPC Wing, DoT.');
    $('#inCheck').innerHTML = '<div class="bstat"><div class="bs ' + (ismIndia ? 'pos' : 'neg') + '"><div class="k">ISM status (ITU)</div><div class="v">' + (ismIndia ? 'ISM band' : 'Non-ISM') + '</div><div class="s">' + ismTxt + '</div></div>' +
      '<div class="bs ' + (ok ? 'pos' : inb && inb.ex === 'part' ? 'amb' : 'neg') + '"><div class="k">India licence status</div><div class="v">' + (ok ? 'Licence-exempt' : inb && inb.ex === 'part' ? 'Partly exempt' : 'Licence needed') + '</div><div class="s">' + exTxt + '</div></div></div>' +
      (inb && inb.note ? '<div class="dg err" style="margin-top:10px"><div class="dgh"><b>RESTRICTION</b><span>' + esc(inb.note) + '</span></div></div>' : '') +
      (lim ? '<div class="dg ' + (/neg/.test(lim) ? 'wrn' : 'ok') + '" style="margin-top:10px"><div class="dgh"><b>POWER CHECK</b><span>Your link against ' + esc(inb.lim) + '</span></div><div class="dgf">' + lim + '</div></div>' : '') +
      '<div class="proof"><div class="k">Statement you can use (with the references below)</div><p id="proofTxt">' + esc(proof) + '</p><button class="btn sm" id="btnProof">Copy statement</button></div>';
    if (!$('#rcLo').value && !$('#rcHi').value) { $('#rcLo').value = S.air.fMin; $('#rcHi').value = S.air.fMax; }
    renderRangeCheck();
    $('#inTbl').innerHTML = '<tr><th>Band</th><th>ITU ISM?</th><th>India status</th><th>Notification / allocation</th><th>Typical use · limits</th><th></th></tr>' + IN_BANDS.map((b, i) => {
      const is = ITU_ISM.find(x => b.lo >= x.lo && b.hi <= x.hi), isIn = is && (!is.note || /special/i.test(is.note));
      return '<tr class="' + (f >= b.lo && f <= b.hi ? 'cur' : '') + '"><td>' + fmtBand(b.lo, b.hi) + '</td><td>' + (isIn ? '<span class="pos">Yes</span> · RR ' + is.rr : is ? '<span class="neg">No</span> · ' + esc(is.note.split(',')[0]) : '<span class="neg">No</span>') + '</td><td><span class="' + EX[b.ex][0] + '">' + EX[b.ex][1] + '</span></td><td>' + esc(b.gsr) + '</td><td>' + esc(b.use) + (b.lim ? '<br><span class="dimt">' + esc(b.lim) + '</span>' : '') + (b.note ? '<br><span class="neg">' + esc(b.note) + '</span>' : '') + '</td><td>' + (b.ex !== 'no' && b.lo >= 30 && b.hi < 10000 ? '<button class="btn sm" data-inuse="' + i + '">Use</button>' : '') + '</td></tr>';
    }).join('');
    $('#ismTbl').innerHTML = '<tr><th>ISM band</th><th>Centre</th><th>ITU RR</th><th>Applies</th></tr>' + ITU_ISM.map(b => '<tr class="' + (f >= b.lo && f <= b.hi ? 'cur' : '') + '"><td>' + fmtBand(b.lo, b.hi) + '</td><td>' + fmtF((b.lo + b.hi) / 2) + '</td><td>No. ' + b.rr + '</td><td>' + esc(b.note || 'All ITU Regions') + '</td></tr>').join('');
  }
  function renderRangeCheck() {
    const lo = parseFloat($('#rcLo').value), hi = parseFloat($('#rcHi').value);
    $('#rcOut').innerHTML = isFinite(lo) && isFinite(hi) ? rangeHtml(Math.min(lo, hi), Math.max(lo, hi), 'Range') : '<div class="hint">Enter a start and an end frequency in MHz.</div>';
  }
  ['rcLo', 'rcHi'].forEach(id => $('#' + id).addEventListener('input', renderRangeCheck));
  $('#v-india').addEventListener('click', e => {
    const q = e.target.closest('[data-rcq]'); if (q) { const [a, b] = q.dataset.rcq.split(','); $('#rcLo').value = a; $('#rcHi').value = b; renderRangeCheck(); return; }
    if (e.target.id === 'btnProof') { const t = $('#proofTxt').textContent; (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast('Statement copied'), () => toast('Select the text to copy it')); return; }
    const b = e.target.closest('[data-inuse]'); if (!b) return;
    const x = IN_BANDS[+b.dataset.inuse], c = +((x.lo + x.hi) / 2).toFixed(2);
    S.env.freqMHz = c; const bb = BANDS.find(y => y.c === c); S.env.band = bb ? bb.id : 'custom';
    ['air', 'ground'].forEach(u => { if (c < S[u].fMin || c > S[u].fMax) { S[u].fMin = x.lo; S[u].fMax = x.hi; } });
    renderCfg(); compute(); toast('Frequency set to ' + c + ' MHz');
  });

  function renderTheory() {
    const ok = '<span class="badge">VERIFIED</span>', y = '<span class="badge y">MODEL</span>';
    $('#theory').innerHTML = `<div class="ptitle">METHODS, EQUATIONS &amp; SOURCES</div>
    <p>Every number in F.L.U.X comes from a published standard, a datasheet or a peer-reviewed paper. <b>VERIFIED</b> means the constants and equations were checked against the primary source, and the self-test below re-checks them against reference values every time this page loads. <b>MODEL</b> marks an engineering approximation; it is listed so you know what it assumes.</p>
    <h3>1 · Free-space path loss ${ok}</h3><span class="eq">FSPL = 20·log₁₀(4π·d·f / c)  ≡ 32.45 + 20log f[MHz] + 20log d[km]</span><p>ITU-R P.525-4. d is the slant range √(d_ground² + Δh²).</p>
    <h3>2 · Earth curvature, radio horizon, Fresnel zone ${ok}</h3>
    <span class="eq">bulge(x) = d₁·d₂ / (2·k·R_e)     horizon = √(2·k·R_e·h₁) + √(2·k·R_e·h₂)     F₁ = √(λ·d₁·d₂ / d)</span>
    <p>R_e = 6371 km, effective-earth factor k (ITU-R P.530 / P.453; 4/3 is the standard atmosphere). The clearance check uses the classic ≥ 60 % of F₁ criterion by default (adjustable in Expert mode).</p>
    <h3>3 · Diffraction loss ${ok}</h3><span class="eq">v = h·√(2/λ·(1/d₁ + 1/d₂))     J(v) = 6.9 + 20·log₁₀(√((v−0.1)² + 1) + v − 0.1),  v > −0.78</span>
    <p>ITU-R P.526-16 §4.1, eq. (31). Applied to the worst point of the earth bulge and to your optional obstacle (single dominant edge). Beyond the radio horizon it is flagged as a fault, because single-edge diffraction underestimates smooth-earth loss there.</p>
    <h3>4 · Two-ray ground reflection ${y}</h3><span class="eq">d > d_c = 4π·h₁·h₂/λ :  PL = 40·log d − 20·log h₁ − 20·log h₂</span><p>Plane-earth model (Rappaport, <i>Wireless Communications</i>, §4.6). It is pessimistic for high-altitude air links, so it is an optional model.</p>
    <h3>5 · Atmospheric &amp; rain loss ${ok}</h3><span class="eq">γ_R = k·R^α  (ITU-R P.838-3 Table 5, log-interpolated)     L_rain = γ_R · d / (1 + d/d₀),  d₀ = 35·e^(−0.015R)</span>
    <p>The horizontal-polarisation coefficients are used (the conservative choice). Gaseous absorption is tabulated from ITU-R P.676 at sea level (7.5 g/m³), which is slightly pessimistic for paths at altitude.</p>
    <h3>6 · Antennas ${ok}</h3><span class="eq">Dipole: G(θ) = G₀ + 20·log|cos(π/2·sinθ)/cosθ|     Others: A(θ,φ) = −min(12(θ/θ₃dB)² + 12(φ/φ₃dB)², SLA)</span>
    <p>Exact half-wave dipole pattern; parabolic main-lobe model from 3GPP TR 38.901 Table 7.3-1 with a side-lobe floor. Gain is evaluated in the real direction of the peer (elevation from geometry plus earth curvature), so near-overhead nulls of omnis appear automatically.</p>
    <h3>7 · Polarisation ${ok}</h3><span class="eq">linear–linear: PLF = −20·log|cos(Δψ + bank)| (capped at XPD)    linear–circular: 3.01 dB    RHCP–LHCP: XPD</span>
    <h3>8 · Coaxial cable ${ok}</h3><p>Attenuation tables from Times Microwave LMR® datasheets (e.g. LMR-400: 3.9 / 6.8 / 10.8 dB per 100 ft at 900 / 2500 / 5800 MHz; LMR-240: 7.6 / 12.9 / 20.4), log-log interpolated across frequency and multiplied by your length, plus per-connector loss. RG-58/174/316 are typical MIL-C-17 values, so use a custom dB/m for exact parts.</p>
    <h3>9 · Noise, SNR &amp; multi-port combining ${ok}</h3><span class="eq">N = −173.98 dBm/Hz + 10·log₁₀B + NF     MRC: SNR = Σ SNRᵢ     STBC/CDD: SNR = P_port·Σᵢⱼ gᵢⱼ / N</span>
    <p>Single = port 1; switched = best port, full power; diversity = all ports, power split per the TOTAL/PER-PORT setting. MIMO SM: each stream’s SINR = S_kk / (N + Σ_{m≠k} S_mk), so cross-polar isolation sets the stream separation. Co-polar LOS collapses to rank 1 and the solver falls back to diversity.</p>
    <h3>10 · Rate tables ${ok}</h3>
    <p><b>OFDM:</b> SNR thresholds derived from the IEEE 802.11-2016 receiver minimum-sensitivity tables (MCS0 −82 … MCS9 −57 dBm at 20 MHz), which assume NF 10 dB plus 5 dB implementation margin: SNR_req = Sens + 101 − 10 − 5 dB → 4, 7, 9, 12, 16, 20, 21, 22, 27, 29 dB. Spectral efficiency 0.325 … 4.33 b/s/Hz (6.5 … 86.7 Mbps at 20 MHz, 800 ns GI) scales linearly with bandwidth.<br>
    <b>LoRa:</b> Semtech SX1276 datasheet Table 13. Demodulator SNR −7.5 (SF7) … −20 dB (SF12); R_b = SF·(BW/2^SF)·4/5.<br><b>Custom:</b> your datasheet sensitivity per rate is used directly.</p>
    <h3>11 · Doppler ICI ${ok}</h3><span class="eq">f_d = v·f/c     ε = f_d/Δf     SIR_ICI ≥ −10·log₁₀((π·ε)²/3)</span><p>Universal bound from Li &amp; Cimini, “Bounds on the interchannel interference of OFDM in time-varying impairments”, IEEE Trans. Commun. 49(3), 2001. Δf = BW/64. It caps the effective SINR.</p>
    <h3>12 · Throughput &amp; margin</h3><span class="eq">rate = highest step with SINR ≥ SNR_req + impl + fade     net = PHY × MAC efficiency     Shannon: C = N_s·B·log₂(1+SINR)</span>
    <h3>Limits of this tool</h3><ul><li>Flat-terrain geometry with an optional single obstacle, not a DEM terrain profile.</li><li>No multipath fading statistics. The fade margin stands in for Rayleigh/Rician fading, airframe shadowing and manoeuvres.</li><li>No interference from other emitters (SINR uses thermal noise + modelled self-interference only).</li><li>Rate tables are generic. For a specific radio, use the “Custom datasheet” waveform with its published sensitivity table.</li></ul>`;
    const r = RF.selfTest(), pass = r.filter(t => t.ok).length;
    $('#testOut').innerHTML = r.map(t => `<span style="color:${t.ok ? '#7fbf9a' : '#d9706f'}">${t.ok ? 'PASS' : 'FAIL'}</span>  ${esc(t.name.padEnd(54))} got ${t.got.toFixed(3).padStart(10)}   ref ${(+t.exp).toFixed(3).padStart(10)} ±${t.tol}`).join('\n') + `\n\n<b style="color:${pass === r.length ? '#7fbf9a' : '#d9706f'}">${pass}/${r.length} reference checks passed</b>`;
  }

  /* ======================================================= chrome */
  /* light / dark theme (saved per browser, not in the shared config) */
  function applyTheme() {
    const light = document.documentElement.dataset.theme === 'light';
    $('#btnTheme').innerHTML = light ? '☾ Dark' : '☀ Light';
    $('#btnTheme').title = light ? 'Switch to the dark theme' : 'Switch to the light theme';
  }
  $('#btnTheme').addEventListener('click', () => {
    const t = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem('linkforge-theme', t); } catch (e) { }
    applyTheme(); compute(); Object.values(charts).forEach(c => c.draw());
  });
  applyTheme();
  function applyNerd() {
    document.body.classList.toggle('nerd', !!S.ui.nerd);
    const b = $('#btnNerd'); b.classList.toggle('on', !!S.ui.nerd); b.innerHTML = '<i></i>Nerd stats ' + (S.ui.nerd ? 'on' : 'off');
  }
  $('#btnNerd').addEventListener('click', () => {
    S.ui.nerd = !S.ui.nerd; applyNerd();
    if (!S.ui.nerd && ['map', 'theory'].includes(S.ui.tab)) setTab('analysis');
    compute(); Object.values(charts).forEach(c => c.draw());
    toast(S.ui.nerd ? 'Nerd stats on: every number, chart and table is shown' : 'Nerd stats off: showing the essentials');
  });
  function setTab(t) {
    if (!S.ui.nerd && ['map', 'theory'].includes(t)) t = 'analysis';
    S.ui.tab = t;
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('active', b.dataset.v === t));
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === 'v-' + t));
    if (t === 'map') drawPolar(); else cancelAnimationFrame(polarAnim);
    if (t === 'required') { fillReqInputs(); scheduleReq(); }
    if (t === 'cable') renderCable();
    if (t === 'theory') renderTheory();
    if (t === 'india') renderIndia();
    if (t === 'expected') renderExpected();
    Object.values(charts).forEach(c => c.draw());
    save();
  }
  $('#tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setTab(b.dataset.v); });
  document.querySelectorAll('[data-help]').forEach(el => { const sp = el.querySelector('span'); if (sp) sp.insertAdjacentHTML('beforebegin', tip(el.dataset.help)); else el.insertAdjacentHTML('beforeend', tip(el.dataset.help)); });
  ['distNum', 'vT', 'exT', 'rqT', 'rqD', 'rqF', 'rqDir', 'ccType', 'ccLen', 'ccF'].forEach(id => {
    const lab = $('#' + id) && $('#' + id).closest('.f, .dist');
    const l = lab && lab.querySelector('label'); if (l && !l.querySelector('.tip')) l.insertAdjacentHTML('beforeend', tip(id));
  });
  const tipBox = document.createElement('div'); tipBox.className = 'tipbox'; document.body.appendChild(tipBox);
  function showTip(el) {
    tipBox.textContent = el.dataset.tip; tipBox.classList.add('on');
    const r = el.getBoundingClientRect(), b = tipBox.getBoundingClientRect();
    let x = Math.min(Math.max(8, r.left + r.width / 2 - b.width / 2), innerWidth - b.width - 8);
    let y = r.bottom + 8; if (y + b.height > innerHeight - 8) y = r.top - b.height - 8;
    tipBox.style.left = x + 'px'; tipBox.style.top = y + 'px';
  }
  const hideTip = () => tipBox.classList.remove('on');
  document.addEventListener('mouseover', e => { const t = e.target.closest('.tip'); t ? showTip(t) : hideTip(); });
  document.addEventListener('focusin', e => { const t = e.target.closest('.tip'); t ? showTip(t) : hideTip(); });
  document.addEventListener('click', e => { const t = e.target.closest('.tip'); if (t) { e.preventDefault(); e.stopPropagation(); showTip(t); } }, true);
  document.addEventListener('scroll', hideTip, true);

  function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); setTimeout(() => t.classList.remove('on'), 2200); }
  $('#btnShare').addEventListener('click', async () => {
    const h = btoa(unescape(encodeURIComponent(JSON.stringify(S))));
    const url = location.href.split('#')[0] + '#' + h;
    history.replaceState(null, '', '#' + h);
    try { await navigator.clipboard.writeText(url); toast('Share link copied to clipboard'); } catch (e) { toast('Link is now in the address bar'); }
  });
  /* ======================================================= file saving (local download or the hosted page's downloads capability) */
  let DL = null;
  try { if (window.claude && typeof window.claude.use === 'function') window.claude.use('downloads').then(d => { DL = d; }).catch(() => { }); } catch (e) { }
  async function saveFile(name, blob) {
    if (DL) {
      try { await DL.save({ filename: name, data: blob }); toast('Saved ' + name); }
      catch (e) { toast(e && e.code === 'declined' ? 'Save cancelled' : 'Could not save the file here (' + ((e && e.code) || 'error') + ')'); }
      return;
    }
    const el = document.createElement('a'); el.href = URL.createObjectURL(blob); el.download = name; document.body.appendChild(el); el.click();
    setTimeout(() => { URL.revokeObjectURL(el.href); el.remove(); }, 2000); toast('Downloaded ' + name);
  }
  const fileStamp = () => new Date().toISOString().slice(0, 10);
  const slug = t => String(t || 'flux').replace(/[^\w\-]+/g, '_').replace(/_+/g, '_').slice(0, 40);

  /* ======================================================= in-page dialog (no browser prompt/confirm) */
  function ask(o) {
    return new Promise(res => {
      const m = $('#modal'), inp = $('#mInput');
      $('#mTitle').textContent = o.title; $('#mBody').innerHTML = o.body || '';
      inp.hidden = o.input === undefined; inp.value = o.input || '';
      $('#mOk').textContent = o.ok || 'OK'; $('#mOk').classList.toggle('danger', !!o.danger);
      m.hidden = false; setTimeout(() => (o.input !== undefined ? inp : $('#mOk')).focus(), 30);
      const done = v => { m.hidden = true; $('#mOk').onclick = $('#mCancel').onclick = m.onkeydown = m.onclick = null; res(v); };
      $('#mOk').onclick = () => { if (o.input !== undefined && !inp.value.trim()) { inp.focus(); return; } done(o.input !== undefined ? inp.value.trim() : true); };
      $('#mCancel').onclick = () => done(null);
      m.onclick = e => { if (e.target === m) done(null); };
      m.onkeydown = e => { if (e.key === 'Escape') done(null); if (e.key === 'Enter') $('#mOk').click(); };
    });
  }

  /* ======================================================= reset */
  $('#btnReset').addEventListener('click', async () => {
    if (!await ask({ title: 'Reset all settings?', body: '<p>Every setting goes back to its default value: frequency, power, antennas, ports, heights, distance and required speed. Your saved presets are kept.</p>', ok: 'Reset', danger: true })) return;
    const ui = S.ui; S = defaultState(); S.ui.tab = ui.tab; S.ui.expert = ui.expert; S.ui.nerd = ui.nerd; S.ui.collapsed = ui.collapsed;
    parseCustom(); history.replaceState(null, '', location.pathname); renderCfg(); fillReqInputs(); fillTarget(); compute(); toast('All settings reset to defaults');
  });

  /* ======================================================= presets: built-in + my presets (save / load / delete / export / import) */
  const USER_KEY = 'flux-presets';
  const loadUser = () => { try { const a = JSON.parse(localStorage.getItem(USER_KEY)); return Array.isArray(a) ? a.filter(p => p && p.name && p.state) : []; } catch (e) { return []; } };
  const saveUser = a => { try { localStorage.setItem(USER_KEY, JSON.stringify(a)); } catch (e) { toast('Browser storage is unavailable, so presets can’t be kept here. Export them to a file instead.'); } };
  const validState = j => j && typeof j === 'object' && j.env && j.air && j.ground && Array.isArray(j.air.ports) && Array.isArray(j.ground.ports);
  function applyState(st, name) {
    const ui = S.ui; S = migrate(clone(st)); S.ui.tab = ui.tab; S.ui.expert = ui.expert; S.ui.nerd = ui.nerd; S.ui.collapsed = ui.collapsed; S.ui.presetName = name;
    parseCustom(); history.replaceState(null, '', location.pathname); renderCfg(); fillReqInputs(); fillTarget(); compute();
  }
  function presetMenu() {
    const mine = loadUser();
    $('#presetPop').innerHTML =
      '<div class="mh">Built-in scenarios</div>' + Object.entries(PRESETS).map(([k, p]) => '<button class="mi" data-pre="b:' + k + '">' + esc(p.label) + '</button>').join('') +
      '<div class="mh">My presets</div>' + (mine.length ? mine.map((p, i) => '<div class="mrow"><button class="mi" data-pre="u:' + i + '">' + esc(p.name) + (S.ui.presetName === p.name ? ' <span class="pos">●</span>' : '') + '</button><button class="mx" data-del="' + i + '" title="Delete this preset" aria-label="Delete ' + esc(p.name) + '">✕</button></div>').join('') : '<div class="mnone">None saved yet</div>') +
      '<div class="msep"></div>' +
      '<button class="mi act" data-act="save">＋ Save current settings as a preset…</button>' +
      '<button class="mi act" data-act="export"' + (mine.length ? '' : ' disabled') + '>⤓ Export my presets (.json)</button>' +
      '<button class="mi act" data-act="exportCur">⤓ Export current settings (.json)</button>' +
      '<button class="mi act" data-act="import">⤒ Import presets or settings (.json)</button>';
  }
  const pop = $('#presetPop'), pbtn = $('#btnPresets');
  const closeMenu = () => { pop.hidden = true; pbtn.setAttribute('aria-expanded', 'false'); };
  pbtn.addEventListener('click', e => { e.stopPropagation(); if (pop.hidden) { presetMenu(); pop.hidden = false; pbtn.setAttribute('aria-expanded', 'true'); } else closeMenu(); });
  document.addEventListener('click', e => { if (!pop.hidden && !e.target.closest('.menu')) closeMenu(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !pop.hidden) closeMenu(); });
  const bundle = list => new Blob([JSON.stringify({ app: 'F.L.U.X', type: 'presets', version: 1, exported: new Date().toISOString(), presets: list }, null, 2)], { type: 'application/json' });
  pop.addEventListener('click', async e => {
    const del = e.target.closest('[data-del]'), pre = e.target.closest('[data-pre]'), act = e.target.closest('[data-act]');
    if (del) {
      e.stopPropagation(); const mine = loadUser(), p = mine[+del.dataset.del]; if (!p) return; closeMenu();
      if (!await ask({ title: 'Delete preset?', body: '<p>Delete <b>' + esc(p.name) + '</b>? This can’t be undone, unless you exported it to a file.</p>', ok: 'Delete', danger: true })) return;
      mine.splice(+del.dataset.del, 1); saveUser(mine); if (S.ui.presetName === p.name) { S.ui.presetName = undefined; save(); } toast('Deleted preset “' + p.name + '”'); return;
    }
    if (pre) {
      closeMenu(); const [kind, key] = pre.dataset.pre.split(':');
      if (kind === 'b') { applyState(PRESETS[key].make(), PRESETS[key].label); toast('Preset loaded: ' + PRESETS[key].label); }
      else { const p = loadUser()[+key]; if (p) { applyState(p.state, p.name); toast('Preset loaded: ' + p.name); } }
      return;
    }
    if (!act || act.disabled) return; closeMenu();
    if (act.dataset.act === 'save') {
      const mine = loadUser();
      const name = await ask({ title: 'Save as preset', body: '<p>Give this setup a name. It’s saved in this browser; use <b>Export my presets</b> to keep a copy or share it.</p>', input: S.ui.presetName && !PRESETS[S.ui.presetName] && mine.some(p => p.name === S.ui.presetName) ? S.ui.presetName : 'My setup ' + (mine.length + 1), ok: 'Save' });
      if (!name) return;
      const i = mine.findIndex(p => p.name.toLowerCase() === name.toLowerCase());
      if (i >= 0 && !await ask({ title: 'Replace preset?', body: '<p>A preset called <b>' + esc(mine[i].name) + '</b> already exists. Replace it with the current settings?</p>', ok: 'Replace' })) return;
      const st = clone(S); delete st.ui.presetName; const entry = { name, saved: new Date().toISOString(), state: st };
      if (i >= 0) mine[i] = entry; else mine.push(entry);
      saveUser(mine); S.ui.presetName = name; save(); toast('Saved preset “' + name + '”');
    } else if (act.dataset.act === 'export') {
      const mine = loadUser(); if (!mine.length) { toast('No saved presets to export'); return; }
      saveFile('flux-presets-' + fileStamp() + '.json', bundle(mine));
    } else if (act.dataset.act === 'exportCur') {
      const name = S.ui.presetName || 'Current settings', st = clone(S); delete st.ui.presetName;
      saveFile('flux-' + slug(name) + '.json', bundle([{ name, saved: new Date().toISOString(), state: st }]));
    } else if (act.dataset.act === 'import') { $('#fileIn').value = ''; $('#fileIn').click(); }
  });
  $('#fileIn').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    let j; try { j = JSON.parse(await f.text()); } catch (err) { toast('That file isn’t valid JSON'); return; }
    let list = [];
    if (j && j.type === 'presets' && Array.isArray(j.presets)) list = j.presets.filter(p => p && validState(p.state)).map(p => ({ name: String(p.name || 'Imported').slice(0, 60), saved: p.saved || new Date().toISOString(), state: p.state }));
    else if (validState(j)) list = [{ name: f.name.replace(/\.json$/i, '').slice(0, 60) || 'Imported', saved: new Date().toISOString(), state: j }];
    if (!list.length) { toast('No F.L.U.X presets found in that file'); return; }
    const mine = loadUser(), names = new Set(mine.map(p => p.name.toLowerCase()));
    list.forEach(p => { let n = p.name, k = 2; while (names.has(n.toLowerCase())) n = p.name + ' (' + (k++) + ')'; names.add(n.toLowerCase()); mine.push(Object.assign({}, p, { name: n })); });
    saveUser(mine);
    if (list.length === 1) { const p = mine[mine.length - 1]; applyState(p.state, p.name); toast('Imported and loaded “' + p.name + '”'); }
    else toast('Imported ' + list.length + ' presets. Open Presets to load one');
  });

  /* ======================================================= PDF report */
  // local copies first (desktop / offline build), then the CDN (hosted copy)
  const PDF_LIBS = [['vendor/jspdf.umd.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'], ['vendor/jspdf.plugin.autotable.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js']];
  const loadOne = src => new Promise((ok, no) => { const el = document.createElement('script'); el.src = src; el.onload = ok; el.onerror = () => { el.remove(); no(new Error('load failed: ' + src)); }; document.head.appendChild(el); });
  const loadScript = async list => { let err; for (const src of list) { try { return await loadOne(src); } catch (e) { err = e; } } throw err; };
  async function ensurePdf() { if (!window.jspdf) await loadScript(PDF_LIBS[0]); if (!window.jspdf.jsPDF.API.autoTable) await loadScript(PDF_LIBS[1]); }
  // the built-in PDF fonts only cover Latin-1, so swap symbols for plain text
  const SAN = { '✔': 'OK', '✖': 'X', '▼': 'DL', '▲': 'UL', '≥': '>=', '≤': '<=', '−': '-', '→': '->', '✈': '', '⌂': '', '⌖': '', '≈': '~', '↺': '', '✎': '*', '–': '-', '—': '-', '’': "'", '‘': "'", '“': '"', '”': '"', '…': '...', '₁': '1', 'θ': 'theta', '●': '*', '★': '*', '⚠': '!', '×': 'x', '²': '2', '⇄': '<->' };
  const san = t => String(t == null ? '' : t).replace(/[\u2010-\u2BFF\u2070-\u209F\u0370-\u03FF\u00D7\u00B2]/g, ch => SAN[ch] !== undefined ? SAN[ch] : '').replace(/[ \t]+/g, ' ').trim();
  const txt = el => { if (!el) return ''; const c = el.cloneNode(true); c.querySelectorAll('.tip,.defc,button,.chev').forEach(x => x.remove()); return san(c.innerText || c.textContent); };
  const tableRows = tbl => [...tbl.rows].map(r => [...r.cells].map(c => txt(c)));
  async function svgPng(svg, W, H) {
    const xml = new XMLSerializer().serializeToString(svg).replace(/<animate[^>]*\/>|<animateMotion[^>]*\/>/g, '');
    const img = new Image(); img.width = W; img.height = H;
    await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml.replace('<svg', '<svg width="' + W + '" height="' + H + '"')); });
    const cv = document.createElement('canvas'); cv.width = W * 1.6; cv.height = H * 1.6; const c = cv.getContext('2d');
    c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); c.drawImage(img, 0, 0, cv.width, cv.height); return cv.toDataURL('image/jpeg', 0.88);
  }
  const canvasPng = cv => { const o = document.createElement('canvas'); o.width = cv.width; o.height = cv.height; const c = o.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, o.width, o.height); c.drawImage(cv, 0, 0); return o.toDataURL('image/jpeg', 0.88); };
  /** draw the analysis visuals in the light theme, grab them as images, then put the page back */
  async function captureVisuals() {
    const root = document.documentElement, theme = root.dataset.theme, hadNerd = document.body.classList.contains('nerd'), tab = S.ui.tab;
    root.dataset.theme = 'light'; document.body.classList.add('nerd'); ['v-analysis', 'v-expected', 'v-india'].forEach(id => $('#' + id).classList.add('cap'));
    const out = {};
    try {
      compute(); S.ui.tab = 'expected'; renderExpected(); S.ui.tab = tab; renderIndia();
      Object.values(charts).forEach(c => c.draw());
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      ['chPow', 'chThr', 'chExp'].forEach(id => { const cv = $('#' + id + ' canvas'); if (cv && cv.width > 10) out[id] = { src: canvasPng(cv), ar: cv.height / cv.width }; });
      try { out.viz = { src: await svgPng($('#viz'), 1100, 380), ar: 380 / 1100 }; } catch (e) { }
      out.ledger = tableRows($('#ledger')); out.range = tableRows($('#rangeTbl')); out.exp = tableRows($('#exTbl'));
      out.band = [...document.querySelectorAll('#inCheck .bs')].map(b => [txt(b.querySelector('.k')), txt(b.querySelector('.v')), txt(b.querySelector('.s'))]);
      out.proof = txt($('#proofTxt'));
    } finally {
      root.dataset.theme = theme; document.body.classList.toggle('nerd', hadNerd); ['v-analysis', 'v-expected', 'v-india'].forEach(id => $('#' + id).classList.remove('cap'));
      S.ui.tab = tab; compute(); Object.values(charts).forEach(c => c.draw());
    }
    return out;
  }
  function configRows() {
    const e = S.env, prof = RF.PROFILES[e.profile], band = BANDS.find(b => b.id === e.band), rows = [];
    const sec = t => rows.push([{ content: t, colSpan: 2, styles: { fontStyle: 'bold', fillColor: [238, 241, 244] } }]);
    sec('Channel (common)');
    rows.push(['Frequency', e.freqMHz + ' MHz' + (band && band.c ? ' (' + band.label + ')' : '')], ['Waveform / modem', prof.label], ['Channel bandwidth', bwName(e.bwMHz)],
      ['Mission distance (ground)', fmtM1(R.D)], ['Required speed', target() > 0 ? fmtRate(target()) : 'not set']);
    ['air', 'ground'].forEach(u => {
      const U = S[u], L = u === 'air' ? R.dn : R.up;
      sec((u === 'air' ? 'Air unit: ' : 'Ground unit: ') + U.name);
      rows.push(['TX power (rated)', f1(U.txPowerDbm) + ' dBm (' + fmtPw(U.txPowerDbm) + '), ' + (U.powerSpec === 'total' ? 'total for the radio' : 'per port')],
        ['Output power', f1(L.ports.pmwDbm + 10 * Math.log10(Math.max(L.ports.nt, 1))) + ' dBm total, ' + L.ports.nt + ' port(s) x ' + f1(L.ports.pmwDbm) + ' dBm'],
        ['EIRP toward the other unit', f1(L.eirp) + ' dBm (' + fmtPw(L.eirp) + ')'],
        ['RF ports / mode', U.numPorts + ' / ' + ({ single: 'single port', switched: 'separately (switched)', diversity: 'simultaneous, diversity', mimo: 'simultaneous, MIMO' })[U.portMode]],
        ['Supported frequency range', U.fMin + ' - ' + U.fMax + ' MHz'], ['Receiver noise figure', f1(U.nf) + ' dB'],
        [u === 'air' ? 'Altitude above ground' : 'Antenna height', fmtM1(U.height)]);
      if (U.moving) rows.push(['Speed', f1(U.speed) + ' m/s (' + f1(U.speed * 3.6) + ' km/h)']);
      for (let i = 0; i < U.numPorts; i++) { const p = U.ports[i], cl = RF.cableLoss(p, e.freqMHz);
        rows.push(['Port ' + (i + 1) + ' antenna', (RF.ANTENNAS[p.antKey] ? RF.ANTENNAS[p.antKey].label : p.antKey) + ', ' + f1(p.gain) + ' dBi, ' + polName(p.pol) + ', beam ' + ((p.hpbwAz || 360) >= 360 ? 'omni' : Math.round(p.hpbwAz) + ' deg') + ' x ' + Math.round(p.hpbwEl) + ' deg' + (p.aim === 'track' ? ', tracking' : '')],
          ['Port ' + (i + 1) + ' feed', p.cableType === 'none' ? 'antenna on the port' : (RF.CABLES[p.cableType] ? RF.CABLES[p.cableType].label : p.cableType) + ', ' + p.cableLenM + ' m, ' + p.connectors + ' connectors: ' + f2(cl.totalDb) + ' dB loss']); }
    });
    sec('Assumptions');
    rows.push(['Fade margin (safety reserve)', f1(e.fadeMargin) + ' dB'], ['Protocol efficiency', Math.round(e.macEff * 100) + ' %'], ['Implementation loss', f1(e.implMargin) + ' dB'],
      ['Propagation model', { fspl_diff: 'Free space + diffraction (ITU-R P.525 + P.526)', tworay: 'Two-ray + diffraction', fspl: 'Free space only (P.525)' }[e.model]], ['Earth k-factor', f2(e.kFactor)],
      ['Rain rate', e.rainRate + ' mm/h'], ['Extra loss', f1(e.miscLoss) + ' dB'], ['Fresnel clearance target', Math.round(FR() * 100) + ' %'],
      ['Terrain obstacle', e.obstacle.enabled ? e.obstacle.heightM + ' m at ' + fmtM1(e.obstacle.distKm * 1000) + ' from the ground unit' : 'none']);
    return rows.map(r => r.map(c => typeof c === 'string' ? san(c) : c));
  }
  async function buildPdf() {
    const btn = $('#btnPdf'), lbl = btn.innerHTML; btn.disabled = true; btn.innerHTML = 'Building PDF…';
    try {
      try { await ensurePdf(); } catch (e) { toast('The PDF library couldn’t load (offline?). Opening the print dialog instead: choose “Save as PDF”.'); setTimeout(() => window.print(), 600); return; }
      const V = await captureVisuals();
      const { jsPDF } = window.jspdf, doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
      const PW = 210, PH = 297, M = 14, CW = PW - 2 * M, ACC = [42, 122, 144], TX = [29, 34, 40], DIM = [91, 100, 112];
      const COL = { ok: [47, 132, 82], marginal: [154, 112, 18], down: [192, 68, 63] };
      let y = M;
      const need = h => { if (y + h > PH - 16) { doc.addPage(); y = M; } };
      const head = t => { need(14); y += 3; doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...ACC); doc.text(san(t), M, y); y += 2; doc.setDrawColor(...ACC); doc.setLineWidth(0.3); doc.line(M, y, PW - M, y); y += 5; };
      const para = (t, o = {}) => { const fs_ = o.size || 9.5; doc.setFont('helvetica', o.bold ? 'bold' : 'normal'); doc.setFontSize(fs_); doc.setTextColor(...(o.color || TX));
        const lines = doc.splitTextToSize(san(t), CW - (o.indent || 0)); lines.forEach(l => { need(fs_ * 0.45); doc.text(l, M + (o.indent || 0), y); y += fs_ * 0.42; }); y += o.gap === undefined ? 1.5 : o.gap; };
      const table = (body, o = {}) => { doc.autoTable(Object.assign({ startY: y, margin: { left: M, right: M }, styles: { fontSize: 8, cellPadding: 1.4, textColor: TX, lineColor: [226, 229, 234], lineWidth: 0.1 }, headStyles: { fillColor: ACC, textColor: 255, fontStyle: 'bold' }, theme: 'grid', body }, o)); y = doc.lastAutoTable.finalY + 5; };
      const image = (im, title) => { if (!im) return; let w = CW, h = CW * im.ar; if (h > 82) { h = 82; w = h / im.ar; } need(h + 8); doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(...DIM); doc.text(san(title), M, y); y += 2; doc.addImage(im.src, 'JPEG', M + (CW - w) / 2, y, w, h, undefined, 'FAST'); y += h + 5; };

      // title block
      doc.setFillColor(...ACC); doc.rect(0, 0, PW, 24, 'F');
      doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(18); doc.text('F.L.U.X  Link Report', M, 12);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text('Frequency & Link Utility eXplorer  -  ' + san(S.air.name) + '  <->  ' + san(S.ground.name), M, 18.5);
      doc.text(new Date().toLocaleString(), PW - M, 18.5, { align: 'right' });
      y = 32;
      if (S.ui.presetName) para('Preset: ' + S.ui.presetName, { color: DIM, size: 9 });

      // verdict
      const vh = $('#verdict .vhead'), st = vh ? ['ok', 'marginal', 'down'].find(c => vh.classList.contains(c)) : 'ok';
      head('1. Result');
      para(txt($('#verdict .vtitle')), { bold: true, size: 13, color: COL[st] || TX });
      para(txt($('#verdict .vsub')));
      const ms = $('#verdict .mission'); if (ms) para(txt(ms), { color: ms.classList.contains('ok') ? COL.ok : COL.down, bold: true, size: 9 });
      para(txt($('#verdict .geoline')), { color: DIM, size: 8.5 });
      table([...document.querySelectorAll('#verdict .vf')].map(f => [txt(f.querySelector('.k')), txt(f.querySelector('.v')), txt(f.querySelector('.s'))]), { head: [['Result', 'Value', 'Detail']], columnStyles: { 0: { cellWidth: 45 }, 1: { cellWidth: 35, fontStyle: 'bold' } } });

      head('2. Output power');
      table([...document.querySelectorAll('#verdict .pwc')].map(p => [txt(p.querySelector('.k')).replace(/ - output power$| · output power$/, ''), txt(p.querySelector('.v')), [...p.querySelectorAll('.s')].map(txt).join(' / ')]), { head: [['Unit', 'Output power', 'Detail']], columnStyles: { 0: { cellWidth: 45 }, 1: { cellWidth: 35, fontStyle: 'bold' } } });

      head('3. Frequency band status');
      if (V.band.length) table(V.band, { head: [['Check', 'Status', 'Basis']], columnStyles: { 0: { cellWidth: 35 }, 1: { cellWidth: 32, fontStyle: 'bold' } } });
      if (V.proof) para(V.proof, { size: 8.5 });
      para('References: National Frequency Allocation Plan 2025 (DoT, Government of India) incl. Annexure-1; ITU Radio Regulations Nos. 5.138 and 5.150; the gazette notification named above. Check the latest amendments on dot.gov.in.', { size: 7.5, color: DIM });

      head('4. Diagnosis and suggestions');
      document.querySelectorAll('#diag .dg').forEach(d => {
        const sev = txt(d.querySelector('.dgh b')), col = d.classList.contains('err') ? COL.down : d.classList.contains('wrn') ? COL.marginal : d.classList.contains('ok') ? COL.ok : ACC;
        para('[' + sev + '] ' + txt(d.querySelector('.dgh span')), { bold: true, color: col, size: 9.5, gap: 0.8 });
        const w = d.querySelector('.dgw'); if (w) { const c = w.cloneNode(true); const em = c.querySelector('em'); if (em) em.remove(); para('Why it matters: ' + txt(c), { size: 8.5, indent: 3, gap: 0.8 }); }
        d.querySelectorAll('.dgf li').forEach(li => para('- ' + txt(li), { size: 8.5, indent: 3, gap: 0.5 }));
        y += 2;
      });

      head('5. Configuration');
      table(configRows(), { columnStyles: { 0: { cellWidth: 55, textColor: DIM } } });

      doc.addPage(); y = M;
      head('6. Link geometry and performance');
      image(V.viz, 'Link geometry (Fresnel zone, Earth bulge, heights)');
      image(V.chThr, 'Net throughput vs ground distance (m)');
      image(V.chPow, 'Received power vs ground distance (m)');
      image(V.chExp, 'Expected speed vs distance, with the required speed');

      if (V.ledger.length > 1) { head('7. Link budget'); table(V.ledger.slice(1).map(r => r.length === 1 ? [{ content: r[0], colSpan: 3, styles: { fontStyle: 'bold', fillColor: [238, 241, 244] } }] : r), { head: [V.ledger[0]] }); }
      if (V.exp.length > 1) { head('8. Speed vs distance'); table(V.exp.slice(1), { head: [V.exp[0]] }); }
      if (V.range.length > 1) { head('9. Rate steps and range'); table(V.range.slice(1), { head: [V.range[0]], styles: { fontSize: 7, cellPadding: 1 } }); }

      head('Method and sources');
      para('Free-space loss ITU-R P.525; diffraction ITU-R P.526; gases ITU-R P.676; rain ITU-R P.838-3 / P.530; coax loss from manufacturer datasheets; rate tables from IEEE 802.11 / Semtech LoRa datasheets; Doppler ICI per Li & Cimini (2001); capacity bound per Shannon. Distances are ground distances; slant range is the straight line between the antennas over the curved Earth. Results are planning estimates: confirm with a field test.', { size: 8, color: DIM });

      const n = doc.getNumberOfPages();
      for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...DIM); doc.text('F.L.U.X - Frequency & Link Utility eXplorer', M, PH - 8); doc.text('Page ' + i + ' of ' + n, PW - M, PH - 8, { align: 'right' }); }
      await saveFile('FLUX-report-' + slug(S.ui.presetName || S.air.name) + '-' + fileStamp() + '.pdf', doc.output('blob'));
    } catch (err) { console.error(err); toast('Couldn’t build the PDF: ' + (err && err.message || err)); }
    finally { btn.disabled = false; btn.innerHTML = lbl; }
  }
  $('#btnPdf').addEventListener('click', buildPdf);

  /* ======================================================= boot */
  S = loadState(); parseCustom();
  applyNerd(); renderCfg(); compute(); setTab(S.ui.tab || 'analysis');
  window.addEventListener('resize', () => { if (R) drawViz(); });
  window.FLUX = window.LinkForge = { get state() { return S; }, get result() { return R; } };
})();
