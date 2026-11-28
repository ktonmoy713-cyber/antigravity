/* ==========================================================================
   AEGIS-TRACE // INTERACTIVE CYBER TELEMETRY & SECURITY LAB ENGINE
   Author: Tonmoy (tonmoy10@protonmail.com)
   ========================================================================== */

(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  /* ------------------------------------------------------------------------
     1. TACTICAL WEBAUDIO SYNTHESIZER (Zero external audio assets)
     ------------------------------------------------------------------------ */
  const sfx = {
    enabled: false,
    ctx: null,
    init() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
    },
    beep(freq = 680, duration = 0.045, type = 'sine', gainVal = 0.035) {
      if (!this.enabled) return;
      try {
        this.init();
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
        gain.gain.setValueAtTime(gainVal, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + duration);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start();
        osc.stop(this.ctx.currentTime + duration);
      } catch (_) {
        // Ignore autoplay restrictions
      }
    },
    click() { this.beep(880, 0.03, 'triangle', 0.025); },
    scan() { this.beep(520, 0.06, 'sine', 0.03); setTimeout(() => this.beep(980, 0.07, 'sine', 0.025), 70); },
    alert() { this.beep(310, 0.09, 'sawtooth', 0.02); }
  };

  /* ------------------------------------------------------------------------
     2. HUD TOAST, COPY HELPERS, MODE SWITCHER & UTC CLOCK
     ------------------------------------------------------------------------ */
  let toastTimer = null;
  function showToast(msg) {
    const el = $('#hudToast');
    if (!el) return;
    el.textContent = `[AEGIS] ${msg}`;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      sfx.click();
      showToast('Copied to clipboard');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      showToast('Copied to clipboard');
    }
  }

  $$('[data-copy-target]').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.copyTarget);
      if (target) copyText(target.textContent.trim());
    });
  });

  $$('[data-copy-text]').forEach(btn => {
    btn.addEventListener('click', () => copyText(btn.dataset.copyText));
  });

  const postureMap = {
    blue: 'SENTINEL_DEFENSE',
    red: 'RED_TEAM_OFFENSIVE',
    ghost: 'GHOST_STEALTH_OPS'
  };

  function setHudMode(mode) {
    if (!postureMap[mode]) return;
    document.documentElement.setAttribute('data-mode', mode);
    $$('.mode-btn').forEach(b => b.classList.toggle('active', b.dataset.setMode === mode));
    const statusEl = $('#postureStatus');
    if (statusEl) statusEl.textContent = postureMap[mode];
    sfx.scan();
    showToast(`HUD Posture -> ${postureMap[mode]}`);
  }

  $$('.mode-btn').forEach(btn => {
    btn.addEventListener('click', () => setHudMode(btn.dataset.setMode));
  });

  const audioBtn = $('#audioToggle');
  if (audioBtn) {
    audioBtn.addEventListener('click', () => {
      sfx.enabled = !sfx.enabled;
      audioBtn.setAttribute('aria-pressed', String(sfx.enabled));
      $('.btn-label', audioBtn).textContent = `SFX: ${sfx.enabled ? 'ON' : 'OFF'}`;
      if (sfx.enabled) sfx.scan();
      showToast(`Tactical WebAudio ${sfx.enabled ? 'ENABLED' : 'MUTED'}`);
    });
  }

  function updateClock() {
    const now = new Date();
    const utc = now.toISOString().slice(11, 19) + ' UTC';
    const el = $('#utcClock');
    if (el) el.textContent = utc;
  }
  updateClock();
  setInterval(updateClock, 1000);

  /* ------------------------------------------------------------------------
     3. 3D WIREFRAME THREAT GLOBE & PACKET TRACKER
     ------------------------------------------------------------------------ */
  const globeCanvas = $('#threatGlobe');
  const packetFeed = $('#packetFeed');
  const globeCoordsEl = $('#globeCoords');

  const globeState = {
    rotY: 0.4,
    rotX: 0.28,
    dragging: false,
    lastX: 0,
    lastY: 0,
    nodes: [
      { name: 'DAC-EDGE (TONMOY)', lat: 23.81, lon: 90.41, role: 'home' },
      { name: 'NYC-CORE', lat: 40.71, lon: -74.0, role: 'sensor' },
      { name: 'FRA-IXP', lat: 50.11, lon: 8.68, role: 'sensor' },
      { name: 'TYO-NODE', lat: 35.67, lon: 139.65, role: 'sensor' },
      { name: 'SGP-GATE', lat: 1.35, lon: 103.81, role: 'sensor' },
      { name: 'LON-SOC', lat: 51.5, lon: -0.12, role: 'sensor' },
      { name: 'SFO-CLOUD', lat: 37.77, lon: -122.41, role: 'sensor' },
      { name: 'GRU-RELAY', lat: -23.55, lon: -46.63, role: 'sensor' }
    ],
    arcs: []
  };

  function getAccentColor() {
    return getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#00f0ff';
  }
  function getAccent2Color() {
    return getComputedStyle(document.documentElement).getPropertyValue('--accent-2').trim() || '#00ff9d';
  }

  function pushPacketLog(tag, msg, isAlert = false) {
    if (!packetFeed) return;
    const div = document.createElement('div');
    div.className = 'feed-line';
    const ts = new Date().toISOString().slice(11, 19);
    div.innerHTML = `<span class="ts">[${ts}]</span> <span class="${isAlert ? 'alert' : ''}">${tag}</span> ${escapeHtml(msg)}`;
    packetFeed.prepend(div);
    while (packetFeed.children.length > 24) {
      packetFeed.removeChild(packetFeed.lastChild);
    }
  }

  function spawnArc(fromIdx, toIdx, alert = false) {
    const a = globeState.nodes[fromIdx];
    const b = globeState.nodes[toIdx];
    if (!a || !b) return;
    globeState.arcs.push({ from: a, to: b, progress: 0, speed: 0.018 + Math.random() * 0.015, alert });
    const proto = ['TLSv1.3', 'SYN-ACK', 'DNSSEC', 'SSH-PROBE', 'ICMP-TRACE'][Math.floor(Math.random() * 5)];
    pushPacketLog(`[${proto}]`, `${a.name} -> ${b.name} (${(12 + Math.random() * 68).toFixed(1)}ms)`, alert);
  }

  if (globeCanvas) {
    const ctx = globeCanvas.getContext('2d');

    function latLonTo3D(lat, lon, r) {
      const phi = (90 - lat) * (Math.PI / 180);
      const theta = (lon + 180) * (Math.PI / 180);
      return {
        x: -r * Math.sin(phi) * Math.cos(theta),
        y: r * Math.cos(phi),
        z: r * Math.sin(phi) * Math.sin(theta)
      };
    }

    function project3D(p, cx, cy) {
      const cosY = Math.cos(globeState.rotY);
      const sinY = Math.sin(globeState.rotY);
      const cosX = Math.cos(globeState.rotX);
      const sinX = Math.sin(globeState.rotX);

      const x1 = p.x * cosY - p.z * sinY;
      const z1 = p.z * cosY + p.x * sinY;
      const y2 = p.y * cosX - z1 * sinX;
      const z2 = z1 * cosX + p.y * sinX;

      const scale = 520 / (520 - z2);
      return { x: cx + x1 * scale, y: cy - y2 * scale, z: z2, scale };
    }

    function drawGlobe() {
      const w = globeCanvas.width;
      const h = globeCanvas.height;
      const cx = w / 2;
      const cy = h / 2;
      const r = Math.min(w, h) * 0.36;
      const accent = getAccentColor();
      const accent2 = getAccent2Color();

      ctx.clearRect(0, 0, w, h);

      if (!globeState.dragging) {
        globeState.rotY += 0.0032;
      }

      // Outer orbital halo
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.12, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.setLineDash([4, 6]);
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.setLineDash([]);

      // Sphere outline
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.25;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.globalAlpha = 1;

      // Latitude rings
      for (let lat = -60; lat <= 60; lat += 30) {
        ctx.beginPath();
        let started = false;
        for (let lon = -180; lon <= 180; lon += 10) {
          const p = project3D(latLonTo3D(lat, lon, r), cx, cy);
          if (p.z > -15) {
            if (!started) { ctx.moveTo(p.x, p.y); started = true; }
            else ctx.lineTo(p.x, p.y);
          } else {
            started = false;
          }
        }
        ctx.strokeStyle = accent;
        ctx.globalAlpha = 0.14;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Longitude meridians
      for (let lon = -180; lon < 180; lon += 30) {
        ctx.beginPath();
        let started = false;
        for (let lat = -85; lat <= 85; lat += 8) {
          const p = project3D(latLonTo3D(lat, lon, r), cx, cy);
          if (p.z > -15) {
            if (!started) { ctx.moveTo(p.x, p.y); started = true; }
            else ctx.lineTo(p.x, p.y);
          } else {
            started = false;
          }
        }
        ctx.strokeStyle = accent;
        ctx.globalAlpha = 0.14;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Animated Packet Arcs
      globeState.arcs = globeState.arcs.filter(arc => arc.progress <= 1.15);
      for (const arc of globeState.arcs) {
        arc.progress += arc.speed;
        const p1 = latLonTo3D(arc.from.lat, arc.from.lon, r);
        const p2 = latLonTo3D(arc.to.lat, arc.to.lon, r);
        const steps = 26;
        const maxStep = Math.min(steps, Math.floor(arc.progress * steps));
        ctx.beginPath();
        let drawn = false;
        for (let i = 0; i <= maxStep; i++) {
          const t = i / steps;
          const lift = 1 + Math.sin(t * Math.PI) * 0.28;
          const mx = (p1.x * (1 - t) + p2.x * t);
          const my = (p1.y * (1 - t) + p2.y * t);
          const mz = (p1.z * (1 - t) + p2.z * t);
          const len = Math.hypot(mx, my, mz) || 1;
          const arcPt = { x: (mx / len) * r * lift, y: (my / len) * r * lift, z: (mz / len) * r * lift };
          const proj = project3D(arcPt, cx, cy);
          if (!drawn) { ctx.moveTo(proj.x, proj.y); drawn = true; }
          else ctx.lineTo(proj.x, proj.y);
        }
        ctx.strokeStyle = arc.alert ? '#ffb800' : accent2;
        ctx.globalAlpha = Math.max(0.15, 1.15 - arc.progress);
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // Sensor Nodes
      for (const node of globeState.nodes) {
        const proj = project3D(latLonTo3D(node.lat, node.lon, r), cx, cy);
        if (proj.z < 0) continue;
        const color = node.role === 'home' ? accent2 : (node.role === 'visitor' ? '#ffb800' : accent);

        ctx.beginPath();
        ctx.arc(proj.x, proj.y, node.role === 'home' ? 5 : 3.5, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(proj.x, proj.y, 8 + Math.sin(Date.now() * 0.005) * 2.5, 0, Math.PI * 2);
        ctx.strokeStyle = color;
        ctx.globalAlpha = 0.4;
        ctx.stroke();
        ctx.globalAlpha = 1;

        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.fillStyle = '#e6f1ff';
        ctx.fillText(node.name, proj.x + 8, proj.y + 3);
      }

      requestAnimationFrame(drawGlobe);
    }

    drawGlobe();

    // Pointer rotation on globe
    globeCanvas.addEventListener('pointerdown', e => {
      globeState.dragging = true;
      globeState.lastX = e.clientX;
      globeState.lastY = e.clientY;
    });
    window.addEventListener('pointerup', () => { globeState.dragging = false; });
    window.addEventListener('pointermove', e => {
      if (!globeState.dragging) return;
      const dx = e.clientX - globeState.lastX;
      const dy = e.clientY - globeState.lastY;
      globeState.lastX = e.clientX;
      globeState.lastY = e.clientY;
      globeState.rotY += dx * 0.008;
      globeState.rotX = Math.max(-1.2, Math.min(1.2, globeState.rotX + dy * 0.008));
      if (globeCoordsEl) {
        const lat = (globeState.rotX * 57.3).toFixed(2);
        const lon = (((globeState.rotY * 57.3) % 360 + 540) % 360 - 180).toFixed(2);
        globeCoordsEl.textContent = `LAT: ${lat}° | LON: ${lon}°`;
      }
    });

    // Periodic simulated packets
    setInterval(() => {
      const a = Math.floor(Math.random() * globeState.nodes.length);
      let b = Math.floor(Math.random() * globeState.nodes.length);
      if (a === b) b = (a + 1) % globeState.nodes.length;
      spawnArc(a, b, Math.random() < 0.25);
    }, 2200);
    spawnArc(1, 0, false);
  }

  $('#injectPulseBtn')?.addEventListener('click', () => {
    sfx.scan();
    for (let i = 0; i < 3; i++) {
      const src = Math.floor(Math.random() * globeState.nodes.length);
      const dst = 0;
      spawnArc(src === dst ? 2 : src, dst, i === 0);
    }
  });

  // Optional User-Triggered Public IP / ASN Ingress Lookup
  $('#traceIngressBtn')?.addEventListener('click', async () => {
    const summaryEl = $('#ingressSummary');
    if (summaryEl) summaryEl.textContent = 'Querying ingress ASN...';
    sfx.scan();
    try {
      const res = await fetch('https://ipwho.is/', { signal: AbortSignal.timeout(5000) });
      const data = await res.json();
      if (!data.success) throw new Error('Lookup unavailable');
      const label = `${data.ip} // ${data.city || 'Unknown'}, ${data.country_code || ''} (${data.connection?.isp || data.connection?.org || 'ASN'})`;
      if (summaryEl) summaryEl.textContent = label;

      const existing = globeState.nodes.findIndex(n => n.role === 'visitor');
      const vNode = {
        name: `YOU (${data.country_code || 'IP'})`,
        lat: Number(data.latitude) || 0,
        lon: Number(data.longitude) || 0,
        role: 'visitor'
      };
      if (existing >= 0) globeState.nodes[existing] = vNode;
      else globeState.nodes.push(vNode);
      const idx = globeState.nodes.length - 1;
      spawnArc(idx, 0, true);
      pushPacketLog('[INGRESS]', `Verified public node: ${label}`, true);
      showToast('Ingress node plotted on radar');
    } catch {
      if (summaryEl) summaryEl.textContent = 'Offline / Blocked by Browser Shield (Local Sandbox Active)';
      pushPacketLog('[INGRESS]', 'External IP lookup blocked or offline — running 100% local.', false);
      showToast('External lookup blocked/offline — local mode active');
    }
  });

  /* ------------------------------------------------------------------------
     4. REAL-TIME VISITOR TELEMETRY & SELF-RECON TRACKER
     ------------------------------------------------------------------------ */
  const telemetryState = {
    stealthSim: false,
    clicks: 0,
    keys: 0,
    lastMouse: null,
    velocity: 0,
    startTime: Date.now(),
    canvasHash: 'computing...',
    webglRenderer: 'probing...',
    vectors: {}
  };

  async function sha256Hex(str) {
    if (window.crypto?.subtle) {
      const buf = new TextEncoder().encode(str);
      const hash = await crypto.subtle.digest('SHA-256', buf);
      return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
    }
    // Fallback deterministic FNV-1a hex if insecure context lacks subtle
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return ('00000000' + (h >>> 0).toString(16)).slice(-8).repeat(4);
  }

  function computeCanvasFingerprint() {
    try {
      const c = document.createElement('canvas');
      c.width = 240; c.height = 60;
      const g = c.getContext('2d');
      g.textBaseline = 'top';
      g.font = '14px "JetBrains Mono", monospace';
      g.fillStyle = '#0b101b';
      g.fillRect(0, 0, 240, 60);
      g.fillStyle = '#00f0ff';
      g.fillText('AEGIS-TRACE::TONMOY', 8, 10);
      g.strokeStyle = '#00ff9d';
      g.arc(190, 30, 18, 0, Math.PI * 1.6);
      g.stroke();
      return c.toDataURL();
    } catch {
      return 'canvas-blocked';
    }
  }

  function getWebGLInfo() {
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl') || c.getContext('experimental-webgl');
      if (!gl) return 'WebGL Disabled';
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        return gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || 'Masked GPU';
      }
      return gl.getParameter(gl.RENDERER) || 'Generic WebGL';
    } catch {
      return 'Blocked';
    }
  }

  async function collectTelemetry() {
    const canvasData = computeCanvasFingerprint();
    telemetryState.canvasHash = await sha256Hex(canvasData);
    telemetryState.webglRenderer = getWebGLInfo();

    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

    telemetryState.vectors = {
      'USER_AGENT': navigator.userAgent,
      'PLATFORM / ARCH': navigator.platform || 'Unknown',
      'CPU CORES (LOGICAL)': navigator.hardwareConcurrency ? `${navigator.hardwareConcurrency} threads` : 'Restricted',
      'DEVICE MEMORY': navigator.deviceMemory ? `~${navigator.deviceMemory} GB` : 'Restricted',
      'DISPLAY GEOMETRY': `${screen.width}x${screen.height} @ ${window.devicePixelRatio || 1}x DPR`,
      'VIEWPORT': `${window.innerWidth}x${window.innerHeight} (${screen.colorDepth}-bit)`,
      'TIMEZONE / LOCALE': `${tz} (${navigator.language})`,
      'WEBGL GPU RENDERER': telemetryState.webglRenderer,
      'NETWORK PROFILE': conn ? `${conn.effectiveType || 'unk'} (~${conn.downlink || '?'} Mbps)` : 'API Restricted',
      'COOKIE / DNT': `Cookies: ${navigator.cookieEnabled ? 'Enabled' : 'Off'} | DNT: ${navigator.doNotTrack || 'Unset'}`,
      'TOUCH POINTS': `${navigator.maxTouchPoints ?? 0} contact points`,
      'CANVAS SHA-256': telemetryState.canvasHash.slice(0, 28) + '...'
    };

    const miniFp = $('#miniFingerprint');
    if (miniFp) miniFp.textContent = telemetryState.canvasHash.slice(0, 12).toUpperCase();
    const cHashEl = $('#canvasHash');
    if (cHashEl) cHashEl.textContent = telemetryState.canvasHash.slice(0, 20) + '...';
    const vecCountEl = $('#liveVectorsCount');
    if (vecCountEl) vecCountEl.textContent = String(Object.keys(telemetryState.vectors).length + 6);

    renderTelemetryMatrix();
  }

  function renderTelemetryMatrix() {
    const table = $('#telemetryTable');
    const scoreEl = $('#exposureScore');
    const ringEl = $('#exposureRing');
    const badgeEl = $('#fpStatusBadge');
    if (!table) return;

    const maskedKeys = new Set(['USER_AGENT', 'WEBGL GPU RENDERER', 'CANVAS SHA-256', 'CPU CORES (LOGICAL)', 'DEVICE MEMORY', 'TIMEZONE / LOCALE']);
    table.innerHTML = '';

    let exposedCount = 0;
    for (const [k, v] of Object.entries(telemetryState.vectors)) {
      const isMasked = telemetryState.stealthSim && maskedKeys.has(k);
      if (!isMasked) exposedCount++;
      const cell = document.createElement('div');
      cell.className = 'tele-cell';
      cell.innerHTML = `
        <div class="tele-k">${escapeHtml(k)}</div>
        <div class="tele-v ${isMasked ? 'masked' : ''}">${isMasked ? '[SHIELDED // SPOOFED ENTROPY]' : escapeHtml(String(v))}</div>
      `;
      table.appendChild(cell);
    }

    const total = Object.keys(telemetryState.vectors).length || 1;
    const score = telemetryState.stealthSim
      ? Math.round((exposedCount / total) * 42)
      : Math.min(96, Math.round((exposedCount / total) * 84 + 10));

    if (scoreEl) scoreEl.textContent = `${score}`;
    if (ringEl) {
      const circ = 364.4;
      ringEl.style.strokeDashoffset = String(circ - (circ * score) / 100);
      ringEl.style.stroke = score > 70 ? '#ffb800' : (score > 45 ? getAccentColor() : '#00ff9d');
    }
    if (badgeEl) {
      badgeEl.textContent = telemetryState.stealthSim ? 'PRIVACY SHIELD SIMULATED' : 'LIVE PROBE';
    }
  }

  // Motion Trace Pad & Live Behavioral Listeners
  const traceCanvas = $('#motionTraceCanvas');
  const traceCtx = traceCanvas ? traceCanvas.getContext('2d') : null;
  let prevTracePt = null;

  window.addEventListener('mousemove', e => {
    const now = performance.now();
    if (telemetryState.lastMouse) {
      const dt = Math.max(1, now - telemetryState.lastMouse.t) / 1000;
      const dist = Math.hypot(e.clientX - telemetryState.lastMouse.x, e.clientY - telemetryState.lastMouse.y);
      telemetryState.velocity = Math.round(dist / dt);
    }
    telemetryState.lastMouse = { x: e.clientX, y: e.clientY, t: now };

    const vecStr = `${String(e.clientX).padStart(4, '0')}, ${String(e.clientY).padStart(4, '0')}`;
    const miniVec = $('#miniCursorVec');
    if (miniVec) miniVec.textContent = vecStr;
    const coordsEl = $('#cursorCoords');
    if (coordsEl) coordsEl.textContent = `${e.clientX}, ${e.clientY}`;
    const velEl = $('#cursorVelocity');
    if (velEl) velEl.textContent = `${telemetryState.velocity} px/s`;

    // Plot normalized cursor on motion trace pad
    if (traceCtx && traceCanvas) {
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * traceCanvas.width;
      const ny = (e.clientY / Math.max(1, window.innerHeight)) * traceCanvas.height;
      if (prevTracePt) {
        traceCtx.beginPath();
        traceCtx.moveTo(prevTracePt.x, prevTracePt.y);
        traceCtx.lineTo(nx, ny);
        traceCtx.strokeStyle = getAccentColor();
        traceCtx.globalAlpha = 0.55;
        traceCtx.lineWidth = 1.4;
        traceCtx.stroke();
        traceCtx.globalAlpha = 1;
      }
      prevTracePt = { x: nx, y: ny };
    }
  }, { passive: true });

  window.addEventListener('click', () => {
    telemetryState.clicks++;
    const el = $('#interactionCounts');
    if (el) el.textContent = `${telemetryState.clicks} / ${telemetryState.keys}`;
  });

  window.addEventListener('keydown', () => {
    telemetryState.keys++;
    const el = $('#interactionCounts');
    if (el) el.textContent = `${telemetryState.clicks} / ${telemetryState.keys}`;
  });

  window.addEventListener('scroll', () => {
    const docH = document.documentElement.scrollHeight - window.innerHeight;
    const pct = docH > 0 ? Math.round((window.scrollY / docH) * 100) : 0;
    const el = $('#scrollDepth');
    if (el) el.textContent = `${pct}%`;
  }, { passive: true });

  setInterval(() => {
    const secs = Math.floor((Date.now() - telemetryState.startTime) / 1000);
    const m = String(Math.floor(secs / 60)).padStart(2, '0');
    const s = String(secs % 60).padStart(2, '0');
    const el = $('#sessionTimer');
    if (el) el.textContent = `${m}:${s}s`;
  }, 1000);

  $('#clearTraceBtn')?.addEventListener('click', () => {
    if (traceCtx && traceCanvas) {
      traceCtx.clearRect(0, 0, traceCanvas.width, traceCanvas.height);
      prevTracePt = null;
      sfx.click();
    }
  });

  $('#stealthSimBtn')?.addEventListener('click', () => {
    telemetryState.stealthSim = !telemetryState.stealthSim;
    $('#stealthSimBtn').setAttribute('aria-pressed', String(telemetryState.stealthSim));
    $('#stealthStateLabel').textContent = telemetryState.stealthSim ? 'ON' : 'OFF';
    sfx.scan();
    renderTelemetryMatrix();
    showToast(`Privacy Shield Sim ${telemetryState.stealthSim ? 'ACTIVATED' : 'DISABLED'}`);
  });

  $('#exportTelemetryBtn')?.addEventListener('click', () => {
    const payload = {
      generator: 'AEGIS-TRACE v4.2 by Tonmoy (tonmoy10@protonmail.com)',
      timestamp: new Date().toISOString(),
      privacyShieldSimulated: telemetryState.stealthSim,
      behavioral: {
        clicks: telemetryState.clicks,
        keystrokes: telemetryState.keys,
        lastCursorVelocityPxPerSec: telemetryState.velocity
      },
      vectors: telemetryState.vectors
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'aegis-telemetry-report.json';
    a.click();
    URL.revokeObjectURL(a.href);
    sfx.scan();
    showToast('Exported aegis-telemetry-report.json');
  });

  collectTelemetry();

  /* ------------------------------------------------------------------------
     5. CYBER SECURITY TOYS WORKBENCH
     ------------------------------------------------------------------------ */
  // Tab switching
  $$('.wb-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      const id = tab.dataset.tab;
      $$('.wb-tab').forEach(t => {
        const active = t === tab;
        t.classList.toggle('active', active);
        t.setAttribute('aria-selected', String(active));
      });
      $$('.wb-pane').forEach(p => p.classList.toggle('active', p.id === `pane-${id}`));
      sfx.click();
    });
  });

  // TOY 1: RECON SCANNER SIMULATOR
  function hashSeed(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
    return h;
  }

  function runSimulatedScan(target, profile = 'stealth') {
    const cleanTarget = (target || 'edge-gw.sentinel.local').trim().replace(/[^a-zA-Z0-9._-]/g, '');
    const logBox = $('#scanLogBox');
    if (!logBox) return;

    sfx.scan();
    const seed = hashSeed(cleanTarget + profile);
    const catalog = [
      { port: 22, svc: 'ssh', banner: 'OpenSSH 9.6p1', risk: 'LOW' },
      { port: 80, svc: 'http', banner: 'nginx/1.26 (301 -> HTTPS)', risk: 'INFO' },
      { port: 443, svc: 'https', banner: 'TLSv1.3 / ALPN h2', risk: 'OK' },
      { port: 6379, svc: 'redis', banner: 'Redis 7.2 (Protected Mode)', risk: 'WARN' },
      { port: 8443, svc: 'k8s-api', banner: 'Kubernetes API Gateway', risk: 'MED' },
      { port: 9090, svc: 'prometheus', banner: 'Metrics Endpoint', risk: 'WARN' }
    ];

    const openPorts = catalog.filter((_, idx) => ((seed >> idx) & 1) === 1 || idx === 2);
    const tlsVer = seed % 3 === 0 ? 'TLS 1.2' : 'TLS 1.3';
    const risks = openPorts.filter(p => p.risk === 'WARN' || p.risk === 'MED').length;
    const grade = risks === 0 && tlsVer === 'TLS 1.3' ? 'A+' : (risks <= 1 ? 'A-' : 'B');

    const lines = [
      `[*] AEGIS-SCAN v4.2 // Profile: ${profile.toUpperCase()}`,
      `[*] Target: ${cleanTarget} (Sandboxed Simulation)`,
      `[*] Resolving virtual DNS & TLS posture...`,
      `[+] TLS Handshake: ${tlsVer} | HSTS: ENFORCED | OCSP Stapling: OK`,
      `------------------------------------------------------------`,
      `PORT      STATE    SERVICE      BANNER / POSTURE`
    ];

    for (const p of openPorts) {
      const portCol = `${p.port}/tcp`.padEnd(10, ' ');
      const stateCol = 'OPEN'.padEnd(9, ' ');
      const svcCol = p.svc.padEnd(13, ' ');
      lines.push(`${portCol}${stateCol}${svcCol}${p.banner} [${p.risk}]`);
    }

    lines.push(`------------------------------------------------------------`);
    lines.push(`[+] Scan complete. Posture Grade: ${grade} | Exposed Ports: ${openPorts.length} | Warnings: ${risks}`);

    logBox.innerHTML = lines.map(l => `<div>${escapeHtml(l)}</div>`).join('');
    $('#scanGrade').textContent = grade;
    $('#scanOpenCount').textContent = String(openPorts.length);
    $('#scanTls').textContent = tlsVer;
    $('#scanRiskCount').textContent = String(risks);
    pushPacketLog('[SCAN]', `Simulated ${profile} scan on ${cleanTarget} -> Grade ${grade}`, risks > 1);
  }

  $('#runScanBtn')?.addEventListener('click', () => {
    runSimulatedScan($('#scanTargetInput').value, $('#scanProfileSelect').value);
  });

  $$('.chip-btn[data-target]').forEach(chip => {
    chip.addEventListener('click', () => {
      $('#scanTargetInput').value = chip.dataset.target;
      runSimulatedScan(chip.dataset.target, $('#scanProfileSelect').value);
    });
  });

  // TOY 2: WEBCRYPTO HASHER, CODEC & JWT INSPECTOR
  async function digestHex(alg, str) {
    if (!window.crypto?.subtle) return 'Requires Secure Context (HTTPS/localhost)';
    const data = new TextEncoder().encode(str);
    const buf = await crypto.subtle.digest(alg, data);
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  async function updateHashes() {
    const val = $('#cryptoInput')?.value ?? '';
    $('#hash256').textContent = await digestHex('SHA-256', val);
    $('#hash384').textContent = await digestHex('SHA-384', val);
    $('#hash512').textContent = await digestHex('SHA-512', val);
  }

  $('#cryptoInput')?.addEventListener('input', updateHashes);
  updateHashes();

  $('#b64EncodeBtn')?.addEventListener('click', () => {
    const el = $('#cryptoInput');
    el.value = btoa(unescape(encodeURIComponent(el.value)));
    updateHashes(); sfx.click();
  });

  $('#b64DecodeBtn')?.addEventListener('click', () => {
    const el = $('#cryptoInput');
    try {
      el.value = decodeURIComponent(escape(atob(el.value.trim())));
      updateHashes(); sfx.click();
    } catch {
      sfx.alert(); showToast('Invalid Base64 string');
    }
  });

  $('#hexEncodeBtn')?.addEventListener('click', () => {
    const el = $('#cryptoInput');
    el.value = Array.from(new TextEncoder().encode(el.value)).map(b => b.toString(16).padStart(2, '0')).join(' ');
    updateHashes(); sfx.click();
  });

  $('#urlEncodeBtn')?.addEventListener('click', () => {
    const el = $('#cryptoInput');
    el.value = encodeURIComponent(el.value);
    updateHashes(); sfx.click();
  });

  function decodeJwtPart(b64u) {
    const b64 = b64u.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(b64u.length / 4) * 4, '=');
    return JSON.parse(decodeURIComponent(escape(atob(b64))));
  }

  function inspectJwt() {
    const raw = ($('#jwtInput')?.value || '').trim();
    const hOut = $('#jwtHeaderOut');
    const pOut = $('#jwtPayloadOut');
    const mOut = $('#jwtMetaOut');
    if (!raw) {
      hOut.textContent = '{}'; pOut.textContent = '{}';
      mOut.textContent = 'Waiting for valid 3-part JWT...';
      return;
    }
    const parts = raw.split('.');
    if (parts.length !== 3) {
      mOut.textContent = 'Invalid format: JWT must contain header.payload.signature';
      return;
    }
    try {
      const header = decodeJwtPart(parts[0]);
      const payload = decodeJwtPart(parts[1]);
      hOut.textContent = JSON.stringify(header, null, 2);
      pOut.textContent = JSON.stringify(payload, null, 2);
      let status = `ALG: ${header.alg || 'none'} | SIG_BYTES: ${parts[2].length}`;
      if (payload.exp) {
        const expMs = payload.exp * 1000;
        const diffMin = Math.round((expMs - Date.now()) / 60000);
        status += diffMin >= 0 ? ` | VALID (${diffMin}m remaining)` : ` | EXPIRED (${Math.abs(diffMin)}m ago)`;
      }
      mOut.textContent = status;
    } catch {
      mOut.textContent = 'Unable to decode Base64URL JSON segments.';
    }
  }

  $('#jwtInput')?.addEventListener('input', inspectJwt);
  $('#loadSampleJwtBtn')?.addEventListener('click', () => {
    const h = btoa(JSON.stringify({ alg: 'EdDSA', typ: 'JWT', kid: 'aegis-2026' })).replace(/=/g, '');
    const p = btoa(JSON.stringify({
      sub: 'tonmoy@aegis-trace',
      role: 'security-architect',
      scope: ['recon:read', 'telemetry:audit'],
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600
    })).replace(/=/g, '');
    $('#jwtInput').value = `${h}.${p}.AegisSignatureDemoVector9x82kL`;
    inspectJwt();
    sfx.click();
  });

  // TOY 3: PASSWORD ENTROPY BREAKER
  function formatDuration(sec) {
    if (!isFinite(sec) || sec > 3.15e16) return 'Centuries+ (Heat Death)';
    if (sec < 0.001) return 'Instant (<1ms)';
    if (sec < 60) return `${sec.toFixed(1)} sec`;
    if (sec < 3600) return `${(sec / 60).toFixed(1)} min`;
    if (sec < 86400) return `${(sec / 3600).toFixed(1)} hrs`;
    if (sec < 31536000) return `${(sec / 86400).toFixed(1)} days`;
    const yrs = sec / 31536000;
    if (yrs > 1e9) return `${(yrs / 1e9).toFixed(1)}B yrs`;
    if (yrs > 1e6) return `${(yrs / 1e6).toFixed(1)}M yrs`;
    return `${Math.round(yrs).toLocaleString()} yrs`;
  }

  function analyzePassword() {
    const pw = $('#passwordTestInput')?.value || '';
    let pool = 0;
    if (/[a-z]/.test(pw)) pool += 26;
    if (/[A-Z]/.test(pw)) pool += 26;
    if (/[0-9]/.test(pw)) pool += 10;
    if (/[^a-zA-Z0-9]/.test(pw)) pool += 33;

    const bits = pw.length && pool ? Math.round(pw.length * Math.log2(pool)) : 0;
    const flags = [];
    if (pw.length < 12) flags.push('Short (<12)');
    if (/(.)\1{2,}/.test(pw)) flags.push('Repeated chars');
    if (/1234|abcd|qwerty|password|admin/i.test(pw)) flags.push('Common sequence');

    const adjustedBits = Math.max(0, bits - flags.length * 14);
    const guesses = Math.pow(2, adjustedBits) / 2;
    const gpuRate = 5e11;      // 8x RTX-4090 fast hash estimate
    const clusterRate = 1e13;  // Distributed botnet cluster

    const pct = Math.min(100, Math.round((adjustedBits / 128) * 100));
    $('#entropyFill').style.width = `${pct}%`;
    $('#entropyBits').textContent = `${adjustedBits} bits`;
    $('#charsetSpace').textContent = `${pool} chars`;

    let verdict = 'CRITICAL WEAK';
    if (adjustedBits >= 100) verdict = 'QUANTUM-RESILIENT';
    else if (adjustedBits >= 75) verdict = 'STRONG / HARDENED';
    else if (adjustedBits >= 50) verdict = 'MODERATE';
    else if (adjustedBits >= 30) verdict = 'WEAK';

    $('#strengthVerdict').textContent = verdict;
    $('#crackTimeGpu').textContent = formatDuration(guesses / gpuRate);
    $('#crackTimeCluster').textContent = formatDuration(guesses / clusterRate);
    $('#patternFlags').textContent = flags.length ? flags.join(', ') : 'Clean (No weak patterns)';
  }

  $('#passwordTestInput')?.addEventListener('input', analyzePassword);
  $('#genPassBtn')?.addEventListener('click', () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*_-+=';
    const arr = new Uint32Array(22);
    crypto.getRandomValues(arr);
    $('#passwordTestInput').value = Array.from(arr, n => chars[n % chars.length]).join('');
    analyzePassword();
    sfx.scan();
  });
  analyzePassword();

  // TOY 4: IOC EXTRACTOR & DEFANGER
  function extractAndDefang() {
    const raw = $('#iocInput')?.value || '';
    const ipv4Re = /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g;
    const urlRe = /\bhttps?:\/\/[^\s"'<>]+/gi;
    const sha256Re = /\b[a-fA-F0-9]{64}\b/g;
    const emailRe = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;

    const urls = [...new Set(raw.match(urlRe) || [])];
    const ips = [...new Set(raw.match(ipv4Re) || [])];
    const hashes = [...new Set(raw.match(sha256Re) || [])];
    const emails = [...new Set(raw.match(emailRe) || [])];

    const defanged = raw
      .replace(/https?:\/\//gi, m => m.toLowerCase().startsWith('https') ? 'hxxps://' : 'hxxp://')
      .replace(ipv4Re, ip => ip.replace(/\./g, '[.]'))
      .replace(emailRe, em => em.replace('@', '[@]').replace(/\./g, '[.]'));

    $('#iocDefangedOut').textContent = defanged || 'No input provided.';

    const items = [
      ...urls.map(v => ({ type: 'URL', val: v.replace(/^https?/i, m => m.toLowerCase() === 'https' ? 'hxxps' : 'hxxp').replace(/\./g, '[.]') })),
      ...ips.map(v => ({ type: 'IPv4', val: v.replace(/\./g, '[.]') })),
      ...emails.map(v => ({ type: 'EMAIL', val: v.replace('@', '[@]') })),
      ...hashes.map(v => ({ type: 'SHA256', val: v }))
    ];

    $('#iocCount').textContent = String(items.length);
    const listOut = $('#iocListOut');
    listOut.innerHTML = items.length
      ? items.map(i => `<div class="ioc-item"><span class="ioc-type">${i.type}</span><span>${escapeHtml(i.val)}</span></div>`).join('')
      : '<div class="dim-msg">No IPs, URLs, emails, or SHA-256 hashes detected.</div>';
    sfx.scan();
  }

  $('#parseIocBtn')?.addEventListener('click', extractAndDefang);
  $('#loadSampleLogBtn')?.addEventListener('click', () => {
    $('#iocInput').value =
      'ALERT src=185.220.101.45 dst=10.0.4.18 proto=HTTPS payload=https://malicious-c2.example.org/dropper.bin ' +
      'reporter=secops@target.corp sha256=e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
    extractAndDefang();
  });

  /* ------------------------------------------------------------------------
     6. INTERACTIVE SHELL (TONMOY//SH) & MATRIX RAIN
     ------------------------------------------------------------------------ */
  const termOut = $('#terminalOutput');
  const termForm = $('#terminalForm');
  const termIn = $('#terminalInput');
  const termHistory = [];
  let histIdx = -1;

  function termPrint(text, cls = '') {
    if (!termOut) return;
    const div = document.createElement('div');
    div.className = `term-line ${cls}`;
    div.textContent = text;
    termOut.appendChild(div);
    termOut.scrollTop = termOut.scrollHeight;
  }

  // Matrix Rain Toggle
  const matrixCanvas = $('#matrixCanvas');
  let matrixRunning = false;
  let matrixInterval = null;

  function toggleMatrix(force) {
    matrixRunning = typeof force === 'boolean' ? force : !matrixRunning;
    if (!matrixCanvas) return;
    matrixCanvas.classList.toggle('active', matrixRunning);
    if (matrixRunning) {
      matrixCanvas.width = window.innerWidth;
      matrixCanvas.height = window.innerHeight;
      const ctx = matrixCanvas.getContext('2d');
      const cols = Math.floor(matrixCanvas.width / 16);
      const drops = Array(cols).fill(1);
      const glyphs = '01AEGISTRACETONMOY#$%&*';
      clearInterval(matrixInterval);
      matrixInterval = setInterval(() => {
        ctx.fillStyle = 'rgba(5, 7, 12, 0.08)';
        ctx.fillRect(0, 0, matrixCanvas.width, matrixCanvas.height);
        ctx.fillStyle = getAccentColor();
        ctx.font = '14px "JetBrains Mono", monospace';
        for (let i = 0; i < drops.length; i++) {
          const ch = glyphs[Math.floor(Math.random() * glyphs.length)];
          ctx.fillText(ch, i * 16, drops[i] * 16);
          if (drops[i] * 16 > matrixCanvas.height && Math.random() > 0.975) drops[i] = 0;
          drops[i]++;
        }
      }, 45);
    } else {
      clearInterval(matrixInterval);
    }
    return matrixRunning;
  }

  const commands = {
    help: () => {
      termPrint('Available commands:', 'ok');
      termPrint('  whoami            - Display author & security researcher profile');
      termPrint('  recon             - Print live browser fingerprint & telemetry summary');
      termPrint('  scan <host>       - Run simulated tactical port/TLS scan');
      termPrint('  hash <text>       - Compute live SHA-256 digest');
      termPrint('  mode <blue|red|ghost> - Switch HUD operational mode');
      termPrint('  audio <on|off>    - Toggle WebAudio tactical SFX');
      termPrint('  game              - Scroll to & launch NEON RONIN combat game');
      termPrint('  matrix            - Toggle ambient cyber matrix overlay');
      termPrint('  contact           - Show Tonmoy direct encrypted email');
      termPrint('  clear             - Clear terminal output');
    },
    whoami: () => {
      termPrint('AUTHOR: Tonmoy // Cyber Security Expert & Threat Telemetry Architect', 'ok');
      termPrint('PROJECT: AEGIS-TRACE (Open-Source GitHub Flagship)');
      termPrint('EMAIL: tonmoy10@protonmail.com');
    },
    recon: () => {
      termPrint(`Canvas SHA-256 : ${telemetryState.canvasHash.slice(0, 32)}...`, 'ok');
      termPrint(`WebGL Renderer : ${telemetryState.webglRenderer}`);
      termPrint(`Platform / CPU : ${navigator.platform} | ${navigator.hardwareConcurrency || '?'} cores`);
      termPrint(`Clicks / Keys  : ${telemetryState.clicks} / ${telemetryState.keys} | Velocity: ${telemetryState.velocity} px/s`);
    },
    contact: () => {
      termPrint('DIRECT ENCRYPTED CHANNEL: tonmoy10@protonmail.com', 'ok');
    },
    matrix: () => {
      const state = toggleMatrix();
      termPrint(`Matrix rain overlay: ${state ? 'ENGAGED' : 'DISENGAGED'}`, 'ok');
    },
    game: () => {
      if (typeof window.launchNeonRoninGame === 'function') {
        window.launchNeonRoninGame();
        termPrint('[+] NEON RONIN // SECTOR 09 Combat Arena launched.', 'ok');
      } else {
        termPrint('Combat module unavailable.', 'warn');
      }
    },
    play: () => commands.game(),
    clear: () => {
      if (termOut) termOut.innerHTML = '';
    }
  };

  async function execCommand(raw) {
    const cmdLine = raw.trim();
    if (!cmdLine) return;
    termHistory.unshift(cmdLine);
    histIdx = -1;
    termPrint(`tonmoy@aegis:~$ ${cmdLine}`, 'dim');
    sfx.click();

    const [cmd, ...rest] = cmdLine.split(/\s+/);
    const arg = rest.join(' ');
    const lower = cmd.toLowerCase();

    if (commands[lower]) {
      commands[lower](arg);
    } else if (lower === 'scan') {
      const target = arg || 'edge-gw.sentinel.local';
      runSimulatedScan(target, 'full');
      termPrint(`[+] Simulated scan dispatched for ${target} (see 03.CYBER_LAB -> RECON SCANNER).`, 'ok');
    } else if (lower === 'hash') {
      if (!arg) return termPrint('Usage: hash <text>', 'warn');
      const h = await digestHex('SHA-256', arg);
      termPrint(`SHA-256: ${h}`, 'ok');
    } else if (lower === 'mode') {
      if (postureMap[arg]) setHudMode(arg);
      else termPrint('Usage: mode <blue|red|ghost>', 'warn');
    } else if (lower === 'audio') {
      const on = arg === 'on';
      sfx.enabled = on;
      if (audioBtn) {
        audioBtn.setAttribute('aria-pressed', String(on));
        $('.btn-label', audioBtn).textContent = `SFX: ${on ? 'ON' : 'OFF'}`;
      }
      if (on) sfx.scan();
      termPrint(`Tactical audio ${on ? 'ON' : 'OFF'}`, 'ok');
    } else {
      termPrint(`Command not found: ${cmd}. Type 'help' for commands.`, 'err');
      sfx.alert();
    }
  }

  termForm?.addEventListener('submit', e => {
    e.preventDefault();
    execCommand(termIn.value);
    termIn.value = '';
  });

  termIn?.addEventListener('keydown', e => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (histIdx + 1 < termHistory.length) {
        histIdx++;
        termIn.value = termHistory[histIdx];
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (histIdx > 0) {
        histIdx--;
        termIn.value = termHistory[histIdx];
      } else {
        histIdx = -1;
        termIn.value = '';
      }
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const val = termIn.value.trim().toLowerCase();
      const allCmds = [...Object.keys(commands), 'scan', 'hash', 'mode', 'audio', 'game'];
      const match = allCmds.find(c => c.startsWith(val));
      if (match) termIn.value = match + ' ';
    }
  });

  $$('.term-cmd-chip').forEach(btn => {
    btn.addEventListener('click', () => execCommand(btn.dataset.cmd));
  });

  /* ------------------------------------------------------------------------
     7. CONTACT PACKET COMPOSER -> MAILTO DISPATCH
     ------------------------------------------------------------------------ */
  $('#contactForm')?.addEventListener('submit', e => {
    e.preventDefault();
    const name = $('#senderName').value.trim();
    const type = $('#inquiryType').value;
    const msg = $('#senderMessage').value.trim();
    const subject = encodeURIComponent(`[AEGIS-TRACE // ${type}] from ${name}`);
    const body = encodeURIComponent(`From: ${name}\nClassification: ${type}\n\n${msg}\n\n-- Dispatched via AEGIS-TRACE HUD`);
    sfx.scan();
    showToast('Launching mail client to tonmoy10@protonmail.com');
    window.location.href = `mailto:tonmoy10@protonmail.com?subject=${subject}&body=${body}`;
  });

  /* ------------------------------------------------------------------------
     8. SCROLL SPY & ESCAPE HELPER
     ------------------------------------------------------------------------ */
  function escapeHtml(str) {
    return str.replace(/[&<>"']/g, m => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
  }

  const navLinks = $$('.nav-link');
  const sections = navLinks.map(l => $(l.getAttribute('href'))).filter(Boolean);
  window.addEventListener('scroll', () => {
    const y = window.scrollY + 140;
    let activeId = '';
    for (const sec of sections) {
      if (sec.offsetTop <= y) activeId = sec.id;
    }
    navLinks.forEach(l => l.classList.toggle('active', l.getAttribute('href') === `#${activeId}`));
  }, { passive: true });
})();
