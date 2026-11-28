/**
 * NEON RONIN // SECTOR 09 — Playable Cyber-Combat Game + Cinematic Mode
 * Integrated into AEGIS-TRACE HUD (respects BLUE / RED / GHOST theme modes).
 */
(function () {
  "use strict";

  const VIRTUAL_W = 1280;
  const VIRTUAL_H = 720;
  const GROUND_Y = 552;
  const GRAVITY = 2150;
  const HIGH_SCORE_KEY = "aegis_neon_ronin_highscore_v1";

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (t) => {
    const c = clamp(t, 0, 1);
    return c * c * (3 - 2 * c);
  };
  const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  const rand = (lo, hi) => lo + Math.random() * (hi - lo);

  // ===========================================================================
  // DOM REFERENCES (Integrated inside #combat-game in index.html)
  // ===========================================================================
  const canvas = document.getElementById("gameCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");

  const meterCanvas = document.getElementById("gameAudioMeter");
  const meterCtx = meterCanvas ? meterCanvas.getContext("2d") : null;

  const startOverlay = document.getElementById("gameStartOverlay");
  const gameOverOverlay = document.getElementById("gameOverOverlay");
  const btnPlayGame = document.getElementById("btnPlayGame");
  const btnWatchDemo = document.getElementById("btnWatchDemo");
  const btnRetryGame = document.getElementById("btnRetryGame");
  const btnSwitchMode = document.getElementById("btnSwitchMode");
  const btnGamePause = document.getElementById("btnGamePause");
  const btnGameSlowMo = document.getElementById("btnGameSlowMo");
  const btnGameMute = document.getElementById("btnGameMute");
  const btnGameOverdrive = document.getElementById("btnGameOverdrive");

  const hudWaveEl = document.getElementById("gameWaveVal");
  const hudScoreEl = document.getElementById("gameScoreVal");
  const hudBestEl = document.getElementById("gameBestVal");
  const hudComboEl = document.getElementById("gameComboVal");
  const hudHpBar = document.getElementById("gameHpBar");
  const hudFocusBar = document.getElementById("gameFocusBar");
  const hudOdBar = document.getElementById("gameOdBar");
  const hudVoicesEl = document.getElementById("gameVoicesVal");
  const finalScoreEl = document.getElementById("gameFinalScore");
  const finalWaveEl = document.getElementById("gameFinalWave");

  const volSfxEl = document.getElementById("gameVolSfx");
  const volMusicEl = document.getElementById("gameVolMusic");
  const volAmbEl = document.getElementById("gameVolAmb");

  const audio = new window.ActionAudioEngine();

  // Dynamic theme accent from AEGIS-TRACE root mode (BLUE / RED / GHOST)
  function getThemeAccent() {
    const mode = document.documentElement.getAttribute("data-mode") || "blue";
    if (mode === "red") return { primary: "#ff3366", secondary: "#ffb800", danger: "#00f0ff" };
    if (mode === "ghost") return { primary: "#00ff9d", secondary: "#7bffd4", danger: "#ff2a85" };
    return { primary: "#00f0ff", secondary: "#00ff9d", danger: "#ff2a85" };
  }

  // ===========================================================================
  // GAME & ENGINE STATE
  // ===========================================================================
  const state = {
    mode: "game", // "game" | "cinematic"
    started: false,
    running: false,
    paused: false,
    gameOver: false,
    clockTime: 0,
    cineTime: 0,
    prevCineTime: 0,
    timeScale: 1.0,
    manualBulletTime: false,
    hitStop: 0,
    impactFlash: 0,
    noirHold: 0,
    lightningFlash: 0,
    wave: 1,
    waveBannerTimer: 0,
    waveClearCooldown: 0,
    score: 0,
    highScore: parseInt(localStorage.getItem(HIGH_SCORE_KEY) || "0", 10) || 0,
    combo: 1,
    comboTimer: 0,
    cam: { x: VIRTUAL_W * 0.5, y: VIRTUAL_H * 0.5, zoom: 1.0, shake: 0 }
  };

  const player = {
    x: 340,
    y: GROUND_Y,
    vx: 0,
    vy: 0,
    facing: 1,
    hp: 100,
    maxHp: 100,
    focus: 100,
    overdrive: 35,
    jumpsLeft: 2,
    onGround: true,
    sliding: false,
    slideTimer: 0,
    dashTimer: 0,
    dashCooldown: 0,
    slashTimer: 0,
    slashCooldown: 0,
    slashCombo: 0,
    invuln: 0,
    crouch: 0.15,
    lean: 0.1,
    runCycle: 0,
    airSpin: 0,
    bladeAngle: -0.4,
    armAngle: -0.35
  };

  const keys = Object.create(null);

  // ===========================================================================
  // BACKGROUND SKYLINE & RAIN
  // ===========================================================================
  const buildings = [];
  for (let layer = 0; layer < 3; layer++) {
    const count = 15 + layer * 4;
    for (let i = 0; i < count; i++) {
      const w = rand(55, 130) * (1 - layer * 0.12);
      const h = rand(180, 430) * (1 - layer * 0.14);
      const x = (i / count) * (VIRTUAL_W + 240) - 120 + rand(-25, 25);
      const neonColor =
        Math.random() < 0.52 ? "#00f0ff" : Math.random() < 0.7 ? "#ff2a85" : "#ffb800";
      const windows = [];
      const cols = Math.floor(w / 14);
      const rows = Math.floor(h / 18);
      for (let r = 1; r < rows - 1; r++) {
        for (let c = 1; c < cols - 1; c++) {
          if (Math.random() < 0.34) {
            windows.push({
              rx: c * 14,
              ry: r * 18,
              color: Math.random() < 0.85 ? "rgba(130, 210, 255, 0.24)" : neonColor
            });
          }
        }
      }
      buildings.push({ layer, x, w, h, neonColor, hasSign: Math.random() < 0.32, windows });
    }
  }

  const rainDrops = [];
  for (let i = 0; i < 180; i++) {
    rainDrops.push({
      x: rand(-100, VIRTUAL_W + 200),
      y: rand(0, VIRTUAL_H),
      len: rand(14, 30),
      speed: rand(780, 1140),
      alpha: rand(0.12, 0.34)
    });
  }

  // ===========================================================================
  // ENTITY & FX POOLS
  // ===========================================================================
  let enemies = [];
  let projectiles = [];
  let particles = [];
  let slashes = [];
  let shockwaves = [];
  let afterimages = [];
  let debris = [];
  let floatingTexts = [];

  function clearPools() {
    enemies = [];
    projectiles = [];
    particles = [];
    slashes = [];
    shockwaves = [];
    afterimages = [];
    debris = [];
    floatingTexts = [];
  }

  function spawnFloatingText(x, y, text, color = "#ffffff") {
    floatingTexts.push({ x, y, vy: -55, text, color, life: 0.9, maxLife: 0.9 });
  }

  function spawnSparks(x, y, count, color, speedMin = 130, speedMax = 560, angleCenter = 0, spread = Math.PI * 2) {
    for (let i = 0; i < count; i++) {
      const a = angleCenter + rand(-spread * 0.5, spread * 0.5);
      const sp = rand(speedMin, speedMax);
      particles.push({
        type: "spark",
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: rand(0.2, 0.65),
        maxLife: 0.65,
        size: rand(1.5, 3.2),
        color,
        gravity: 950
      });
    }
  }

  function spawnSmoke(x, y, count, color = "rgba(180,210,240,0.3)") {
    for (let i = 0; i < count; i++) {
      particles.push({
        type: "smoke",
        x: x + rand(-16, 16),
        y: y + rand(-12, 12),
        vx: rand(-48, 48),
        vy: rand(-90, -20),
        life: rand(0.45, 1.1),
        maxLife: 1.1,
        size: rand(11, 28),
        color,
        gravity: -25
      });
    }
  }

  function spawnSlash(x, y, radius, startA, endA, color, thickness = 16, life = 0.22) {
    slashes.push({ x, y, radius, startA, endA, color, thickness, life, maxLife: life });
  }

  function spawnShockwave(x, y, maxR, color, life = 0.38, lineWidth = 4) {
    shockwaves.push({ x, y, r: 8, maxR, color, life, maxLife: life, lineWidth });
  }

  function spawnExplosion(x, y, scale = 1.0, color = "#ff6a2a") {
    const accent = getThemeAccent().primary;
    spawnShockwave(x, y, 150 * scale, "#ffffff", 0.32, 5.5);
    spawnShockwave(x, y, 225 * scale, color, 0.5, 3.8);
    spawnSparks(x, y, Math.floor(34 * scale), "#ffae42", 160, 720 * scale);
    spawnSparks(x, y, Math.floor(20 * scale), accent, 120, 480 * scale);
    spawnSmoke(x, y, Math.floor(11 * scale), "rgba(40, 48, 65, 0.62)");
    for (let i = 0; i < Math.floor(8 * scale); i++) {
      debris.push({
        x,
        y,
        vx: rand(-320, 320) * scale,
        vy: rand(-480, -110) * scale,
        rot: rand(0, Math.PI * 2),
        vrot: rand(-11, 11),
        w: rand(6, 15) * scale,
        h: rand(4, 9) * scale,
        color: Math.random() < 0.5 ? "#263244" : color,
        life: rand(0.8, 1.5)
      });
    }
    state.cam.shake = Math.max(state.cam.shake, 14 * scale);
    state.impactFlash = Math.max(state.impactFlash, 0.28 * Math.min(1.4, scale));
  }

  // ===========================================================================
  // VERLET SCARF
  // ===========================================================================
  const scarfNodes = [];
  for (let i = 0; i < 11; i++) {
    scarfNodes.push({ x: 340 - i * 10, y: GROUND_Y - 76, px: 340 - i * 10, py: GROUND_Y - 76 });
  }

  function resetScarf(ax, ay) {
    for (let i = 0; i < scarfNodes.length; i++) {
      scarfNodes[i].x = ax - i * 10;
      scarfNodes[i].y = ay;
      scarfNodes[i].px = scarfNodes[i].x;
      scarfNodes[i].py = scarfNodes[i].y;
    }
  }

  function updateScarf(ax, ay, facing, dt) {
    if (dt <= 0) return;
    scarfNodes[0].x = ax;
    scarfNodes[0].y = ay;
    const t = state.clockTime;
    const windX = -180 * facing + Math.sin(t * 7.5) * 70;
    const windY = Math.cos(t * 9.0) * 50 + 35;

    for (let i = 1; i < scarfNodes.length; i++) {
      const n = scarfNodes[i];
      const vx = (n.x - n.px) * 0.9;
      const vy = (n.y - n.py) * 0.9;
      n.px = n.x;
      n.py = n.y;
      n.x += vx + windX * dt * dt * 18;
      n.y += vy + windY * dt * dt * 18;
    }
    const segLen = 9.5;
    for (let iter = 0; iter < 5; iter++) {
      scarfNodes[0].x = ax;
      scarfNodes[0].y = ay;
      for (let i = 1; i < scarfNodes.length; i++) {
        const a = scarfNodes[i - 1];
        const b = scarfNodes[i];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 0.001;
        const diff = (dist - segLen) / dist;
        if (i === 1) {
          b.x -= dx * diff;
          b.y -= dy * diff;
        } else {
          a.x += dx * diff * 0.35;
          a.y += dy * diff * 0.35;
          b.x -= dx * diff * 0.65;
          b.y -= dy * diff * 0.65;
        }
      }
    }
  }

  // ===========================================================================
  // GAME WAVE SPAWNER & ENEMY AI
  // ===========================================================================
  function startWave(waveNum) {
    state.wave = waveNum;
    state.waveBannerTimer = 2.0;
    audio.setIntensityOverride(waveNum % 3 === 0 ? 4 : Math.min(3, waveNum + 1));

    const tier = Math.floor((waveNum - 1) / 3);
    const hpMult = 1 + tier * 0.35;

    if (waveNum % 3 === 1) {
      // Strike Drone Squadron
      const count = 3 + Math.min(3, tier);
      for (let i = 0; i < count; i++) {
        enemies.push({
          type: "drone",
          x: rand(780, 1140),
          y: -60 - i * 45,
          targetX: rand(680, 1120),
          targetY: rand(190, 380),
          vx: 0,
          vy: 0,
          hp: Math.round(55 * hpMult),
          maxHp: Math.round(55 * hpMult),
          fireCd: rand(1.1, 2.2),
          phase: rand(0, Math.PI * 2),
          flash: 0
        });
      }
    } else if (waveNum % 3 === 2) {
      // Cyber-Enforcers + Drone Support
      const enfCount = 2 + Math.min(2, tier);
      for (let i = 0; i < enfCount; i++) {
        const fromLeft = i % 2 === 1 && waveNum >= 5;
        enemies.push({
          type: "enforcer",
          hasLance: i % 2 === 0,
          x: fromLeft ? rand(180, 320) : rand(840, 1080),
          y: -80 - i * 40,
          vx: 0,
          vy: 0,
          hp: Math.round(120 * hpMult),
          maxHp: Math.round(120 * hpMult),
          attackCd: rand(1.0, 1.8),
          flash: 0
        });
      }
      enemies.push({
        type: "drone",
        x: 960,
        y: -70,
        targetX: 920,
        targetY: 230,
        vx: 0,
        vy: 0,
        hp: Math.round(60 * hpMult),
        maxHp: Math.round(60 * hpMult),
        fireCd: 1.4,
        phase: 0,
        flash: 0
      });
    } else {
      // BOSS: WARDEN MECH
      audio.playThunder();
      state.cam.shake = 14;
      enemies.push({
        type: "mech",
        x: 1030,
        y: GROUND_Y + 220,
        targetY: GROUND_Y + 4,
        hp: Math.round(420 * hpMult),
        maxHp: Math.round(420 * hpMult),
        missileCd: 2.2,
        railCd: 5.0,
        railCharge: 0,
        railFiring: 0,
        flash: 0
      });
      enemies.push({
        type: "drone",
        x: 820,
        y: -60,
        targetX: 780,
        targetY: 220,
        vx: 0,
        vy: 0,
        hp: Math.round(55 * hpMult),
        maxHp: Math.round(55 * hpMult),
        fireCd: 1.6,
        phase: 1,
        flash: 0
      });
    }
  }

  function addScore(points) {
    const gained = Math.round(points * state.combo);
    state.score += gained;
    state.combo = Math.min(10, state.combo + 1);
    state.comboTimer = 3.2;
    if (state.score > state.highScore) {
      state.highScore = state.score;
      localStorage.setItem(HIGH_SCORE_KEY, String(state.highScore));
    }
    return gained;
  }

  function damagePlayer(amount) {
    if (player.invuln > 0 || state.gameOver) return;
    player.hp = Math.max(0, player.hp - amount);
    player.invuln = 0.7;
    state.combo = 1;
    state.cam.shake = Math.max(state.cam.shake, 14);
    state.impactFlash = 0.32;
    audio.playDamage();
    spawnSparks(player.x, player.y - 45, 22, "#ff3366", 150, 500);
    spawnFloatingText(player.x, player.y - 95, `-${amount}`, "#ff3366");

    if (player.hp <= 0) {
      state.gameOver = true;
      state.running = false;
      audio.setPlaying(false);
      audio.playExplosion(1.3);
      spawnExplosion(player.x, player.y - 40, 1.2, "#ff3366");
      finalScoreEl.textContent = state.score.toLocaleString();
      finalWaveEl.textContent = String(state.wave);
      gameOverOverlay.classList.remove("hidden");
    }
  }

  function damageEnemy(enemy, amount, hitX, hitY, isDeflect = false) {
    enemy.hp -= amount;
    enemy.flash = 0.14;
    const accent = getThemeAccent().primary;
    spawnSparks(hitX, hitY, isDeflect ? 26 : 16, isDeflect ? "#ffffff" : accent, 150, 520);
    spawnFloatingText(hitX, hitY - 26, `${amount}${isDeflect ? " PARRY!" : ""}`, isDeflect ? "#ffb800" : "#ffffff");
    player.overdrive = Math.min(100, player.overdrive + (isDeflect ? 18 : 9));

    if (enemy.hp <= 0) {
      const idx = enemies.indexOf(enemy);
      if (idx !== -1) enemies.splice(idx, 1);
      const pts = enemy.type === "mech" ? 1200 : enemy.type === "enforcer" ? 300 : 150;
      const gained = addScore(pts);
      spawnFloatingText(enemy.x, enemy.y - 50, `+${gained}`, "#00ff9d");
      if (enemy.type === "mech") {
        audio.playExplosion(1.5);
        spawnExplosion(enemy.x, enemy.y - 160, 1.5, "#ff2a85");
        spawnExplosion(enemy.x - 45, enemy.y - 90, 1.1, "#ffb800");
        state.hitStop = 0.14;
      } else {
        audio.playExplosion(enemy.type === "enforcer" ? 0.95 : 0.78);
        spawnExplosion(enemy.x, enemy.y - (enemy.type === "enforcer" ? 50 : 0), enemy.type === "enforcer" ? 0.95 : 0.8, "#ff2a85");
        state.hitStop = 0.045;
      }
    }
  }

  // ===========================================================================
  // PLAYER COMBAT ACTIONS
  // ===========================================================================
  function triggerSlash() {
    if (!state.running || state.paused || state.gameOver || state.mode !== "game") return;
    if (player.slashCooldown > 0) return;

    const accent = getThemeAccent().primary;
    player.slashCombo = (player.slashCombo + 1) % 3;
    const heavy = player.slashCombo === 2;
    player.slashTimer = 0.22;
    player.slashCooldown = 0.21;
    player.bladeAngle = heavy ? 0.9 : player.slashCombo === 0 ? -0.95 : 0.55;

    audio.playSlash(heavy);

    const cx = player.x + player.facing * 42;
    const cy = player.y - (player.sliding ? 26 : 52);
    const startA = player.facing === 1 ? -1.45 : Math.PI + 1.45;
    const endA = player.facing === 1 ? 1.25 : Math.PI - 1.25;
    spawnSlash(player.x + player.facing * 12, cy, heavy ? 112 : 92, startA, endA, accent, heavy ? 20 : 14, 0.2);

    // 1. Deflect incoming projectiles within blade arc!
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      if (p.friendly) continue;
      if (Math.hypot(p.x - cx, p.y - cy) <= 105) {
        if (p.type === "missile") {
          // Slice missile cleanly
          spawnSparks(p.x, p.y, 18, "#ffb800", 140, 440);
          addScore(75);
          projectiles.splice(i, 1);
          audio.playDeflect(1);
        } else {
          // Reflect plasma bolt back at nearest enemy!
          p.friendly = true;
          p.color = accent;
          let target = enemies[0];
          let bestDist = Infinity;
          for (const e of enemies) {
            const ey = e.type === "mech" ? e.y - 180 : e.type === "enforcer" ? e.y - 55 : e.y;
            const d = Math.hypot(e.x - p.x, ey - p.y);
            if (d < bestDist) { bestDist = d; target = e; }
          }
          if (target) {
            const ey = target.type === "mech" ? target.y - 180 : target.type === "enforcer" ? target.y - 55 : target.y;
            const ang = Math.atan2(ey - p.y, target.x - p.x);
            p.vx = Math.cos(ang) * 1280;
            p.vy = Math.sin(ang) * 1280;
          } else {
            p.vx = player.facing * 1280;
            p.vy = -80;
          }
          audio.playDeflect(player.slashCombo);
          spawnShockwave(p.x, p.y, 46, "#ffffff", 0.2, 3);
          state.hitStop = 0.04;
          player.overdrive = Math.min(100, player.overdrive + 12);
        }
      }
    }

    // 2. Hit enemies within slash range
    const reach = heavy ? 128 : 108;
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      const ey = e.type === "mech" ? e.y - 150 : e.type === "enforcer" ? e.y - 55 : e.y;
      if (Math.hypot(e.x - cx, ey - cy) <= reach) {
        if (e.type === "enforcer" && e.hasLance && Math.random() < 0.35) {
          audio.playParryClash();
          spawnShockwave(cx, cy, 70, "#ffd166", 0.25, 4);
        }
        damageEnemy(e, heavy ? 52 : 34, e.x, ey, false);
        state.hitStop = Math.max(state.hitStop, heavy ? 0.06 : 0.03);
      }
    }
  }

  function triggerDash() {
    if (!state.running || state.paused || state.gameOver || state.mode !== "game") return;
    if (player.dashCooldown > 0) return;

    player.dashTimer = 0.16;
    player.dashCooldown = 0.85;
    player.invuln = Math.max(player.invuln, 0.28);
    player.vx = player.facing * 1280;
    player.vy = 0;
    audio.playDash();
    spawnShockwave(player.x, player.y - 45, 65, getThemeAccent().primary, 0.24, 3);

    // Dash-cut enemies in front along dash vector
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      const ey = e.type === "mech" ? e.y - 150 : e.type === "enforcer" ? e.y - 55 : e.y;
      const dx = (e.x - player.x) * player.facing;
      if (dx >= -25 && dx <= 240 && Math.abs(ey - (player.y - 45)) <= 125) {
        damageEnemy(e, 48, e.x, ey, false);
      }
    }
  }

  function triggerOverdrive() {
    if (!state.running || state.paused || state.gameOver || state.mode !== "game") return;
    if (player.overdrive < 100) return;

    player.overdrive = 0;
    player.invuln = 0.9;
    state.noirHold = 0.52;
    state.impactFlash = 0.65;
    state.cam.shake = 20;
    audio.playOverdriveCut();

    const accent = getThemeAccent().primary;
    spawnSlash(VIRTUAL_W * 0.5, 410, 560, -0.14, 0.14, accent, 28, 0.5);

    // Clear hostile projectiles
    for (let i = projectiles.length - 1; i >= 0; i--) {
      if (!projectiles[i].friendly) {
        spawnSparks(projectiles[i].x, projectiles[i].y, 10, accent, 120, 360);
        projectiles.splice(i, 1);
      }
    }

    // Massive slash across all enemies!
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      const ey = e.type === "mech" ? e.y - 160 : e.type === "enforcer" ? e.y - 55 : e.y;
      damageEnemy(e, 195, e.x, ey, true);
    }
  }

  function triggerJump() {
    if (!state.running || state.paused || state.gameOver || state.mode !== "game") return;
    // Wall-kick check on left Spire or right Relay Pylon!
    const onLeftWall = !player.onGround && player.x >= 140 && player.x <= 250 && player.y > 250;
    const onRightWall = !player.onGround && player.x >= 1125 && player.x <= 1215 && player.y > 250;

    if (onLeftWall) {
      player.vy = -820;
      player.vx = 520;
      player.facing = 1;
      player.jumpsLeft = 1;
      audio.playLanding(0.65);
      spawnShockwave(232, player.y - 20, 60, getThemeAccent().primary, 0.28, 3);
      return;
    }
    if (onRightWall) {
      player.vy = -820;
      player.vx = -520;
      player.facing = -1;
      player.jumpsLeft = 1;
      audio.playLanding(0.65);
      spawnShockwave(1148, player.y - 20, 60, getThemeAccent().primary, 0.28, 3);
      return;
    }

    if (player.jumpsLeft > 0) {
      player.vy = player.onGround ? -840 : -760;
      player.onGround = false;
      player.jumpsLeft--;
      player.sliding = false;
      audio.playFootstep();
      spawnSparks(player.x, player.y, 10, getThemeAccent().primary, 70, 220, -Math.PI * 0.5, 1.6);
    }
  }

  // ===========================================================================
  // GAME UPDATE LOOP
  // ===========================================================================
  function updateGame(dtReal) {
    const bulletTimeActive = (keys["ShiftLeft"] || keys["ShiftRight"] || keys["KeyE"] || state.manualBulletTime) && player.focus > 2;
    if (bulletTimeActive) {
      player.focus = Math.max(0, player.focus - dtReal * 28);
      if (player.focus <= 2) state.manualBulletTime = false;
    } else {
      player.focus = Math.min(100, player.focus + dtReal * 16);
    }

    const targetScale = bulletTimeActive ? 0.34 : 1.0;
    state.timeScale = lerp(state.timeScale, targetScale, 1 - Math.exp(-dtReal * 12));

    if (state.noirHold > 0) state.noirHold = Math.max(0, state.noirHold - dtReal);
    if (state.hitStop > 0) {
      state.hitStop = Math.max(0, state.hitStop - dtReal);
      return;
    }

    const dt = dtReal * state.timeScale;
    state.clockTime += dt;

    if (state.comboTimer > 0) {
      state.comboTimer -= dtReal;
      if (state.comboTimer <= 0) state.combo = 1;
    }
    if (state.waveBannerTimer > 0) state.waveBannerTimer = Math.max(0, state.waveBannerTimer - dtReal);

    // Player cooldowns
    player.dashCooldown = Math.max(0, player.dashCooldown - dtReal);
    player.slashCooldown = Math.max(0, player.slashCooldown - dtReal);
    player.slashTimer = Math.max(0, player.slashTimer - dtReal);
    player.invuln = Math.max(0, player.invuln - dtReal);

    // Movement input
    const left = keys["KeyA"] || keys["ArrowLeft"];
    const right = keys["KeyD"] || keys["ArrowRight"];
    const down = keys["KeyS"] || keys["ArrowDown"];

    if (player.dashTimer > 0) {
      player.dashTimer -= dtReal;
      if (Math.random() < 0.85) {
        afterimages.push({ x: player.x, y: player.y, lean: player.lean, life: 0.22, maxLife: 0.22 });
      }
    } else {
      const moveDir = (right ? 1 : 0) - (left ? 1 : 0);
      if (moveDir !== 0) {
        player.facing = moveDir;
        player.vx = lerp(player.vx, moveDir * (player.sliding ? 560 : 445), 1 - Math.exp(-dt * 18));
        if (player.onGround && !player.sliding) {
          player.runCycle += dt * 16;
          if (Math.sin(player.runCycle) > 0.96 && Math.random() < 0.45) audio.playFootstep();
        }
      } else {
        player.vx = lerp(player.vx, 0, 1 - Math.exp(-dt * 14));
      }

      if (down && player.onGround && Math.abs(player.vx) > 120) {
        player.sliding = true;
        if (Math.random() < 0.65) spawnSparks(player.x, GROUND_Y, 1, "#ffb800", 60, 200, -Math.PI * 0.8, 0.7);
      } else {
        player.sliding = false;
      }

      player.vy += GRAVITY * dt;
    }

    const prevY = player.y;
    player.x = clamp(player.x + player.vx * dt, 70, VIRTUAL_W - 70);
    player.y += player.vy * dt;

    // Spire rooftop platform collision (x: 148..232, y: 268)
    if (player.x >= 145 && player.x <= 235 && prevY <= 270 && player.y >= 268 && player.vy >= 0) {
      player.y = 268;
      player.vy = 0;
      player.onGround = true;
      player.jumpsLeft = 2;
    } else if (player.y >= GROUND_Y) {
      if (!player.onGround && player.vy > 480) {
        audio.playLanding(0.75);
        spawnSparks(player.x, GROUND_Y, 12, getThemeAccent().primary, 60, 220, -Math.PI * 0.5, 1.4);
      }
      player.y = GROUND_Y;
      player.vy = 0;
      player.onGround = true;
      player.jumpsLeft = 2;
    } else {
      player.onGround = false;
    }

    // Pose cosmetics
    player.crouch = player.sliding ? 0.92 : !player.onGround ? 0.36 : Math.abs(player.vx) > 40 ? 0.22 : 0.14;
    player.lean = player.sliding ? -0.82 : clamp(player.vx / 900, -0.45, 0.45);
    if (player.slashTimer <= 0) {
      player.bladeAngle = Math.abs(player.vx) > 160 ? 2.55 : -0.42;
    }
    player.armAngle = player.bladeAngle * 0.75;

    // Update Enemies
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      e.flash = Math.max(0, e.flash - dtReal);
      if (e.type === "drone") {
        e.phase += dt * 2.5;
        e.x = lerp(e.x, e.targetX + Math.sin(e.phase * 0.7) * 55, 1 - Math.exp(-dt * 2.2));
        e.y = lerp(e.y, e.targetY + Math.cos(e.phase) * 24, 1 - Math.exp(-dt * 2.5));
        e.fireCd -= dt;
        if (e.fireCd <= 0) {
          e.fireCd = rand(1.9, 3.0);
          const ang = Math.atan2(player.y - 45 - e.y, player.x - e.x);
          audio.playLaserShot(rand(0.92, 1.16));
          projectiles.push({
            x: e.x,
            y: e.y,
            vx: Math.cos(ang) * 690,
            vy: Math.sin(ang) * 690,
            color: "#ff2a85",
            friendly: false
          });
        }
      } else if (e.type === "enforcer") {
        if (e.y < GROUND_Y) {
          e.vy += GRAVITY * dt;
          e.y = Math.min(GROUND_Y, e.y + e.vy * dt);
          if (e.y === GROUND_Y) audio.playLanding(0.95);
        } else {
          const dx = player.x - e.x;
          const dist = Math.abs(dx);
          const dir = dx >= 0 ? 1 : -1;
          if (e.hasLance) {
            if (dist > 78) e.x += dir * 165 * dt;
            e.attackCd -= dt;
            if (dist <= 90 && e.attackCd <= 0) {
              e.attackCd = 1.45;
              spawnSlash(e.x + dir * 42, GROUND_Y - 56, 75, -1, 1, "#ff2a85", 12, 0.2);
              if (Math.hypot(player.x - (e.x + dir * 42), player.y - 45 - (GROUND_Y - 56)) < 85) {
                damagePlayer(16);
              }
            }
          } else {
            if (dist > 340) e.x += dir * 110 * dt;
            e.attackCd -= dt;
            if (e.attackCd <= 0) {
              e.attackCd = 2.0;
              audio.playLaserShot(0.84);
              projectiles.push({
                x: e.x + dir * 32,
                y: GROUND_Y - 72, // high shot so player can slide underneath!
                vx: dir * 680,
                vy: 0,
                color: "#ff2a85",
                friendly: false
              });
            }
          }
        }
      } else if (e.type === "mech") {
        e.y = lerp(e.y, e.targetY, 1 - Math.exp(-dt * 2.5));
        e.missileCd -= dt;
        e.railCd -= dt;

        if (e.missileCd <= 0) {
          e.missileCd = 3.8;
          audio.playMissileLaunch();
          for (let m = 0; m < 3; m++) {
            projectiles.push({
              type: "missile",
              x: e.x - 90,
              y: e.y - 260 + m * 22,
              vx: -430 - m * 40,
              vy: (m - 1) * 75,
              color: "#ffb800",
              friendly: false
            });
          }
        }

        if (e.railCd <= 0 && e.railCharge === 0 && e.railFiring === 0) {
          e.railCharge = 1.15;
          audio.playRailgunCharge();
        }
        if (e.railCharge > 0) {
          e.railCharge -= dt;
          if (e.railCharge <= 0) {
            e.railCharge = 0;
            e.railFiring = 0.72;
            audio.playRailgunBeam();
            state.cam.shake = 16;
          }
        }
        if (e.railFiring > 0) {
          e.railFiring -= dt;
          // Beam sits at e.y - 195 (~360px height, jump/slide check)
          const beamY = e.y - 195;
          if (player.x < e.x && Math.abs((player.y - (player.sliding ? 18 : 48)) - beamY) < 34) {
            damagePlayer(24);
          }
          if (e.railFiring <= 0) e.railCd = 4.6;
        }
      }
    }

    // Check wave completion
    if (enemies.length === 0 && !state.gameOver) {
      if (state.waveClearCooldown <= 0) {
        state.waveClearCooldown = 1.5;
        audio.playWaveClear();
        player.hp = Math.min(player.maxHp, player.hp + 15);
        spawnFloatingText(player.x, player.y - 110, "WAVE CLEARED +15 HP", "#00ff9d");
      } else {
        state.waveClearCooldown -= dtReal;
        if (state.waveClearCooldown <= 0) {
          startWave(state.wave + 1);
        }
      }
    }

    // Projectiles update
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.type === "missile" && Math.random() < 0.65) {
        spawnSmoke(p.x + 12, p.y, 1, "rgba(200,210,225,0.25)");
      }
      if (p.friendly) {
        for (let j = enemies.length - 1; j >= 0; j--) {
          const e = enemies[j];
          const ey = e.type === "mech" ? e.y - 160 : e.type === "enforcer" ? e.y - 55 : e.y;
          const r = e.type === "mech" ? 95 : 42;
          if (Math.hypot(p.x - e.x, p.y - ey) <= r) {
            damageEnemy(e, 72, p.x, p.y, true);
            projectiles.splice(i, 1);
            break;
          }
        }
      } else {
        const hurtY = player.y - (player.sliding ? 18 : 48);
        const hurtR = player.sliding ? 20 : 28;
        if (Math.hypot(p.x - player.x, p.y - hurtY) <= hurtR) {
          damagePlayer(p.type === "missile" ? 20 : 14);
          projectiles.splice(i, 1);
          continue;
        }
      }
      if (p.x < -160 || p.x > VIRTUAL_W + 180 || p.y < -160 || p.y > VIRTUAL_H + 120) {
        projectiles.splice(i, 1);
      }
    }

    // Scarf & Camera
    const scarfX = player.x + player.facing * (player.lean * 22 - 4);
    const scarfY = player.y - 76 + player.crouch * 28;
    updateScarf(scarfX, scarfY, player.facing, Math.min(dtReal, 0.033) * state.timeScale);

    const targetCamX = clamp(player.x * 0.25 + VIRTUAL_W * 0.375, VIRTUAL_W * 0.44, VIRTUAL_W * 0.56);
    const targetCamY = VIRTUAL_H * 0.5 - (GROUND_Y - player.y) * 0.12;
    state.cam.x = lerp(state.cam.x, targetCamX, 1 - Math.exp(-dtReal * 6));
    state.cam.y = lerp(state.cam.y, targetCamY, 1 - Math.exp(-dtReal * 6));
    state.cam.zoom = lerp(state.cam.zoom, bulletTimeActive ? 1.07 : 1.0, 1 - Math.exp(-dtReal * 6));
  }

  // ===========================================================================
  // CINEMATIC DEMO MODE (35s Choreographed Action Short)
  // ===========================================================================
  const CINE_TOTAL = 35.0;
  function evaluateCinematicHero(t) {
    const h = {
      x: 190, y: 266, facing: 1, lean: 0.15, crouch: 0.55,
      armAngle: -0.6, bladeDrawn: true, bladeAngle: -0.5, airSpin: 0, sliding: false, runCycle: 0
    };
    if (t < 3.6) { h.x = 190; h.y = 266; h.bladeDrawn = false; h.crouch = 0.62; }
    else if (t < 4.35) {
      const p = (t - 3.6) / 0.75;
      h.x = lerp(190, 320, smoothstep(p));
      h.y = lerp(266, GROUND_Y, p * p) - Math.sin(p * Math.PI) * 110;
      h.airSpin = p * Math.PI * 2;
      h.bladeDrawn = false;
    } else if (t < 6.0) {
      h.x = 320; h.y = GROUND_Y;
      h.crouch = lerp(0.85, 0.14, smoothstep((t - 4.5) / 0.55));
      h.bladeDrawn = t >= 4.92;
      h.bladeAngle = -0.38;
    } else if (t < 10.4) {
      h.x = lerp(340, 1110, smoothstep((t - 8.6) / 1.8));
      h.y = GROUND_Y;
      h.runCycle = (t - 8.6) * 16;
      h.bladeAngle = t < 8.6 ? Math.sin((t - 6.2) * 14) * 1.4 : 2.6;
    } else if (t < 13.0) {
      const p = (t - 10.4) / 2.6;
      h.x = lerp(1110, 480, smoothstep(p));
      h.y = lerp(300, GROUND_Y, Math.pow(p, 1.5)) - Math.sin(p * Math.PI) * 120;
      h.facing = p < 0.75 ? -1 : 1;
    } else if (t < 22.0) {
      h.x = lerp(520, 845, smoothstep((t - 17.5) / 2.0));
      h.y = GROUND_Y;
      h.sliding = t >= 18.55 && t <= 19.65;
      h.crouch = h.sliding ? 0.92 : 0.25;
      h.bladeAngle = t >= 19.7 && t <= 20.4 ? Math.sin(t * 22) * 1.3 : -0.45;
    } else if (t < 28.0) {
      h.x = lerp(845, 240, smoothstep((t - 22.0) / 1.4));
      h.y = GROUND_Y - (t >= 26.35 && t <= 27.3 ? Math.sin(((t - 26.35) / 0.95) * Math.PI) * 180 : 0);
      h.crouch = t >= 27.3 ? 0.78 : 0.25;
      h.bladeAngle = t >= 27.3 ? 2.9 : -0.45;
    } else {
      h.x = lerp(240, 1120, clamp((t - 28.02) / 0.16, 0, 1));
      h.y = GROUND_Y;
      h.facing = -1;
      h.bladeDrawn = t < 32.1;
      h.bladeAngle = -2.8;
    }
    return h;
  }

  function updateCinematic(dtReal) {
    const targetScale = (state.cineTime >= 6.4 && state.cineTime <= 8.6) || (state.cineTime >= 27.3 && state.cineTime <= 28.0) ? 0.28 : 1.0;
    state.timeScale = lerp(state.timeScale, targetScale, 1 - Math.exp(-dtReal * 12));
    if (state.noirHold > 0) state.noirHold = Math.max(0, state.noirHold - dtReal);
    state.prevCineTime = state.cineTime;
    state.cineTime += dtReal * state.timeScale;
    state.clockTime = state.cineTime;

    if (state.prevCineTime < 4.35 && state.cineTime >= 4.35) {
      audio.playLanding(1.0);
      spawnShockwave(320, GROUND_Y, 140, getThemeAccent().primary, 0.4, 4);
      state.cam.shake = 10;
    }
    if (state.prevCineTime < 4.92 && state.cineTime >= 4.92) audio.playUnsheathe();
    if (state.prevCineTime < 28.02 && state.cineTime >= 28.02) {
      audio.playOverdriveCut();
      state.noirHold = 0.6;
      state.impactFlash = 0.7;
      state.cam.shake = 20;
      spawnSlash(690, 440, 520, -0.14, 0.14, getThemeAccent().primary, 26, 0.5);
    }
    if (state.prevCineTime < 28.82 && state.cineTime >= 28.82) {
      audio.playExplosion(1.45);
      spawnExplosion(1025, 385, 1.45, "#ff2a85");
    }
    if (state.prevCineTime < 32.02 && state.cineTime >= 32.02) audio.playSheathe();

    if (state.cineTime >= CINE_TOTAL) {
      state.cineTime = 0;
      state.prevCineTime = 0;
      audio.resetSequencer(0);
    }
    const ch = evaluateCinematicHero(state.cineTime);
    updateScarf(ch.x - ch.facing * 6, ch.y - 76 + ch.crouch * 28, ch.facing, Math.min(dtReal, 0.033) * state.timeScale);
  }

  // ===========================================================================
  // FX & RENDERING
  // ===========================================================================
  function updateFX(dtReal) {
    const dt = dtReal * state.timeScale;
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.type === "spark" && p.y > GROUND_Y) {
        p.y = GROUND_Y; p.vy *= -0.42; p.vx *= 0.72;
      }
    }
    for (let i = slashes.length - 1; i >= 0; i--) {
      slashes[i].life -= dt;
      if (slashes[i].life <= 0) slashes.splice(i, 1);
    }
    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const s = shockwaves[i];
      s.life -= dt;
      if (s.life <= 0) { shockwaves.splice(i, 1); continue; }
      s.r = lerp(8, s.maxR, easeOutCubic(1 - s.life / s.maxLife));
    }
    for (let i = afterimages.length - 1; i >= 0; i--) {
      afterimages[i].life -= dtReal;
      if (afterimages[i].life <= 0) afterimages.splice(i, 1);
    }
    for (let i = debris.length - 1; i >= 0; i--) {
      const d = debris[i];
      d.life -= dt;
      if (d.life <= 0) { debris.splice(i, 1); continue; }
      d.vy += 980 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.rot += d.vrot * dt;
      if (d.y > GROUND_Y) { d.y = GROUND_Y; d.vy *= -0.35; d.vx *= 0.7; }
    }
    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.life -= dtReal;
      ft.y += ft.vy * dtReal;
      if (ft.life <= 0) floatingTexts.splice(i, 1);
    }
    state.impactFlash = Math.max(0, state.impactFlash - dtReal * 2.4);
    state.lightningFlash = Math.max(0, state.lightningFlash - dtReal * 1.9);
    state.cam.shake = Math.max(0, state.cam.shake - dtReal * 28);
  }

  function drawHero(h, noirMode) {
    const accent = getThemeAccent().primary;
    ctx.save();
    ctx.translate(h.x, h.y);
    if (h.invuln > 0 && Math.floor(state.clockTime * 24) % 2 === 0) ctx.globalAlpha = 0.55;

    if (!noirMode && h.y > GROUND_Y - 65) {
      ctx.save();
      ctx.scale(1, -0.35);
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.ellipse(0, 0, 20, 44, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.rotate(h.airSpin || 0);
    ctx.scale(h.facing, 1);

    const crouchY = h.crouch * 26;
    const bodyColor = noirMode ? "#000000" : "#0b1220";
    const hipY = -44 + crouchY;
    const shoulderX = h.lean * 24;
    const shoulderY = hipY - 34 + crouchY * 0.25;

    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const stride = Math.sin(h.runCycle || 0);

    // Back leg
    ctx.strokeStyle = noirMode ? "#000" : "#080d18";
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(0, hipY);
    ctx.lineTo(h.sliding ? -12 : -12 - stride * 18, h.sliding ? -12 : -22 + crouchY * 0.6);
    ctx.lineTo(h.sliding ? -22 : -18 - stride * 24, h.sliding ? -2 : 0);
    ctx.stroke();

    // Front leg
    ctx.strokeStyle = bodyColor;
    ctx.lineWidth = 9.5;
    ctx.beginPath();
    ctx.moveTo(0, hipY);
    ctx.lineTo(h.sliding ? 26 : 12 + stride * 18, h.sliding ? -6 : -22 + crouchY * 0.6);
    ctx.lineTo(h.sliding ? 48 : 16 + stride * 24, h.sliding ? -4 : 0);
    ctx.stroke();

    // Torso
    ctx.strokeStyle = bodyColor;
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(0, hipY);
    ctx.lineTo(shoulderX, shoulderY);
    ctx.stroke();

    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(shoulderX * 0.2 + 3, hipY - 6);
    ctx.lineTo(shoulderX + 4, shoulderY + 3);
    ctx.stroke();

    // Head + Visor
    const headX = shoulderX + h.lean * 6 + 2;
    const headY = shoulderY - 14;
    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.arc(headX, headY, 9.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.shadowColor = accent;
    ctx.shadowBlur = 14;
    ctx.fillStyle = accent;
    ctx.fillRect(headX + 1, headY - 3, 9.5, 3.6);
    ctx.restore();

    // Arm + Plasma Katana
    const handX = shoulderX + Math.cos(h.armAngle) * 22;
    const handY = shoulderY + Math.sin(h.armAngle) * 22;
    ctx.strokeStyle = bodyColor;
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.moveTo(shoulderX, shoulderY);
    ctx.lineTo(handX, handY);
    ctx.stroke();

    if (h.bladeDrawn !== false) {
      const localA = h.facing === -1 ? Math.PI - h.bladeAngle : h.bladeAngle;
      const tipX = handX + Math.cos(localA) * 78;
      const tipY = handY + Math.sin(localA) * 78;
      ctx.save();
      ctx.shadowColor = accent;
      ctx.shadowBlur = 18;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(handX, handY);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  function drawScarf(noirMode) {
    const accent = getThemeAccent().primary;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (let i = 0; i < scarfNodes.length - 1; i++) {
      const a = scarfNodes[i];
      const b = scarfNodes[i + 1];
      const t = 1 - i / scarfNodes.length;
      ctx.strokeStyle = accent;
      ctx.globalAlpha = noirMode ? 0.9 : 0.4 + t * 0.52;
      ctx.lineWidth = 2 + t * 6.5;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawEnemies(noirMode) {
    for (const e of enemies) {
      ctx.save();
      if (e.type === "drone") {
        ctx.translate(e.x, e.y);
        ctx.fillStyle = e.flash > 0 ? "#ffffff" : "#141d2e";
        ctx.strokeStyle = "#486080";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-26, -4); ctx.lineTo(-12, -16); ctx.lineTo(14, -16);
        ctx.lineTo(26, -2); ctx.lineTo(16, 12); ctx.lineTo(-16, 12);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#ff2a85";
        ctx.beginPath();
        ctx.arc(-6, -1, 5.5, 0, Math.PI * 2);
        ctx.fill();

        // HP mini bar
        ctx.fillStyle = "rgba(0,0,0,0.6)";
        ctx.fillRect(-20, -26, 40, 4);
        ctx.fillStyle = "#ff2a85";
        ctx.fillRect(-20, -26, 40 * clamp(e.hp / e.maxHp, 0, 1), 4);
      } else if (e.type === "enforcer") {
        ctx.translate(e.x, e.y);
        ctx.fillStyle = e.flash > 0 ? "#ffffff" : "#161c2b";
        ctx.strokeStyle = "#3a4b68";
        ctx.lineWidth = 2;
        ctx.fillRect(-18, -48, 12, 48);
        ctx.fillRect(6, -48, 12, 48);
        ctx.beginPath();
        ctx.roundRect(-24, -104, 48, 60, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#ff2a85";
        ctx.fillRect(-14, -116, 22, 5);
        if (e.hasLance) {
          ctx.strokeStyle = "#ff2a85";
          ctx.lineWidth = 4.5;
          ctx.beginPath();
          ctx.moveTo(-16, -78);
          ctx.lineTo(-82, -56);
          ctx.stroke();
        }
        ctx.fillStyle = "rgba(0,0,0,0.6)";
        ctx.fillRect(-24, -132, 48, 5);
        ctx.fillStyle = "#ff2a85";
        ctx.fillRect(-24, -132, 48 * clamp(e.hp / e.maxHp, 0, 1), 5);
      } else if (e.type === "mech") {
        ctx.translate(e.x, e.y);
        const hull = noirMode ? "#000000" : e.flash > 0 ? "#3b4c6b" : "#111827";
        ctx.fillStyle = hull;
        ctx.strokeStyle = noirMode ? "#00f0ff" : "#3b4c6b";
        ctx.lineWidth = 3;
        ctx.fillRect(-75, -130, 38, 130); ctx.strokeRect(-75, -130, 38, 130);
        ctx.fillRect(30, -130, 38, 130); ctx.strokeRect(30, -130, 38, 130);
        ctx.beginPath();
        ctx.moveTo(-98, -135); ctx.lineTo(-115, -245); ctx.lineTo(-65, -295);
        ctx.lineTo(65, -295); ctx.lineTo(115, -245); ctx.lineTo(95, -135);
        ctx.closePath();
        ctx.fill(); ctx.stroke();

        // Railgun core
        ctx.save();
        ctx.shadowColor = "#ff2a85";
        ctx.shadowBlur = e.railCharge > 0 ? 36 : 18;
        ctx.fillStyle = "#ff2a85";
        ctx.beginPath();
        ctx.arc(-18, -195, e.railCharge > 0 ? 34 : 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(-18, -195, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Firing beam
        if (e.railFiring > 0) {
          ctx.save();
          ctx.shadowColor = "#ff2a85";
          ctx.shadowBlur = 32;
          ctx.fillStyle = "#ff2a85";
          ctx.fillRect(-1300, -216, 1300, 42);
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(-1300, -205, 1300, 20);
          ctx.restore();
        }

        // Boss Health Bar
        ctx.fillStyle = "rgba(0,0,0,0.75)";
        ctx.fillRect(-95, -322, 190, 9);
        ctx.fillStyle = "#ff2a85";
        ctx.fillRect(-95, -322, 190 * clamp(e.hp / e.maxHp, 0, 1), 9);
      }
      ctx.restore();
    }
  }

  function render(dtReal) {
    const noirMode = state.noirHold > 0;
    const accent = getThemeAccent().primary;

    const rect = canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.max(320, Math.floor(rect.width * dpr));
    const ch = Math.max(180, Math.floor(rect.height * dpr));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }

    ctx.save();
    const scale = Math.max(cw / VIRTUAL_W, ch / VIRTUAL_H);
    ctx.translate(cw * 0.5, ch * 0.5);
    ctx.scale(scale, scale);

    const sx = (Math.random() - 0.5) * state.cam.shake * 2;
    const sy = (Math.random() - 0.5) * state.cam.shake * 2;
    ctx.scale(state.cam.zoom, state.cam.zoom);
    ctx.translate(-state.cam.x + sx, -state.cam.y + sy);

    // Sky & Parallax City
    if (noirMode) {
      ctx.fillStyle = "#02050a";
      ctx.fillRect(-200, -200, VIRTUAL_W + 400, VIRTUAL_H + 400);
    } else {
      const sky = ctx.createLinearGradient(0, 0, 0, VIRTUAL_H);
      sky.addColorStop(0, "#050914");
      sky.addColorStop(0.58, "#0b1428");
      sky.addColorStop(1, "#131c33");
      ctx.fillStyle = sky;
      ctx.fillRect(-200, -200, VIRTUAL_W + 400, VIRTUAL_H + 400);

      for (let layer = 0; layer < 3; layer++) {
        const parallax = (state.cam.x - VIRTUAL_W * 0.5) * (0.28 - layer * 0.08);
        for (const b of buildings) {
          if (b.layer !== layer) continue;
          const bx = b.x - parallax;
          const by = GROUND_Y - b.h;
          ctx.fillStyle = layer === 0 ? "#060b16" : layer === 1 ? "#091020" : "#0d162b";
          ctx.fillRect(bx, by, b.w, b.h + 120);
          ctx.fillStyle = b.neonColor;
          ctx.globalAlpha = 0.35 + layer * 0.15;
          ctx.fillRect(bx, by, b.w, 2.5);
          for (const win of b.windows) {
            ctx.fillStyle = win.color;
            ctx.fillRect(bx + win.rx, by + win.ry, 6, 8);
          }
          ctx.globalAlpha = 1;
        }
      }
    }

    // Left Spire Platform & Right Wall-Kick Pylon
    ctx.fillStyle = noirMode ? "#000" : "#101829";
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.fillRect(148, 268, 84, GROUND_Y - 268);
    ctx.strokeRect(148, 268, 84, GROUND_Y - 268);
    ctx.fillRect(1148, 270, 56, GROUND_Y - 270);
    ctx.strokeRect(1148, 270, 56, GROUND_Y - 270);

    // Rooftop Deck
    ctx.fillStyle = noirMode ? "#000" : "#0b111e";
    ctx.fillRect(-300, GROUND_Y, VIRTUAL_W + 600, 300);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-300, GROUND_Y);
    ctx.lineTo(VIRTUAL_W + 300, GROUND_Y);
    ctx.stroke();

    // Afterimages
    for (const a of afterimages) {
      ctx.save();
      ctx.globalAlpha = (a.life / a.maxLife) * 0.35;
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.ellipse(a.x, a.y - 42, 14, 38, a.lean * 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Enemies or Cinematic Boss
    if (state.mode === "game") {
      drawEnemies(noirMode);
    } else if (state.cineTime >= 22.0 && state.cineTime <= 29.6) {
      // Draw showcase mech in cinematic mode
      const fakeMech = { type: "mech", x: 1030, y: GROUND_Y + 4, hp: 420, maxHp: 420, railCharge: state.cineTime >= 25.3 && state.cineTime < 26.38 ? 1 : 0, railFiring: state.cineTime >= 26.38 && state.cineTime < 27.2 ? 1 : 0, flash: 0 };
      enemies = [fakeMech];
      drawEnemies(noirMode);
      enemies = [];
    }

    // Hero & Scarf
    const activeHero = state.mode === "game" ? player : evaluateCinematicHero(state.cineTime);
    drawScarf(noirMode);
    drawHero(activeHero, noirMode);

    // Projectiles
    for (const p of projectiles) {
      ctx.save();
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 14;
      const ang = Math.atan2(p.vy, p.vx);
      ctx.strokeStyle = p.color;
      ctx.lineWidth = p.type === "missile" ? 6 : 5;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - Math.cos(ang) * 28, p.y - Math.sin(ang) * 28);
      ctx.stroke();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    // Slashes
    for (const s of slashes) {
      const alpha = clamp(s.life / s.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.shadowColor = s.color;
      ctx.shadowBlur = 22;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.thickness * alpha;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, s.startA, s.endA, s.endA < s.startA);
      ctx.stroke();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = Math.max(2, s.thickness * 0.35 * alpha);
      ctx.stroke();
      ctx.restore();
    }

    // Shockwaves
    for (const w of shockwaves) {
      const alpha = clamp(w.life / w.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = w.color;
      ctx.lineWidth = w.lineWidth * alpha;
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Debris & Particles
    for (const d of debris) {
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(d.rot);
      ctx.fillStyle = d.color;
      ctx.fillRect(-d.w * 0.5, -d.h * 0.5, d.w, d.h);
      ctx.restore();
    }
    for (const p of particles) {
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (p.type === "spark") {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.025, p.y - p.vy * 0.025);
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1.35 - alpha * 0.35), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Floating Damage/Score Popups
    ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.textAlign = "center";
    for (const ft of floatingTexts) {
      ctx.save();
      ctx.globalAlpha = clamp(ft.life / ft.maxLife, 0, 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }

    // Rain
    ctx.save();
    ctx.strokeStyle = "rgba(175, 225, 255, 0.32)";
    ctx.lineWidth = 1.2;
    const step = Math.min(dtReal, 0.04) * state.timeScale;
    for (const r of rainDrops) {
      r.x -= r.speed * 0.24 * step;
      r.y += r.speed * step;
      if (r.y > GROUND_Y + 8) { r.y = rand(-80, -10); r.x = rand(-80, VIRTUAL_W + 260); }
      ctx.globalAlpha = r.alpha;
      ctx.beginPath();
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(r.x - r.len * 0.24, r.y + r.len);
      ctx.stroke();
    }
    ctx.restore();

    ctx.restore();

    // Screen-Space Flash & Wave Banner
    ctx.save();
    ctx.scale(cw / VIRTUAL_W, ch / VIRTUAL_H);
    if (state.impactFlash > 0.01) {
      ctx.fillStyle = `rgba(215, 248, 255, ${state.impactFlash * 0.6})`;
      ctx.fillRect(0, 0, VIRTUAL_W, VIRTUAL_H);
    }
    if (state.waveBannerTimer > 0 && state.mode === "game") {
      ctx.globalAlpha = clamp(state.waveBannerTimer, 0, 1);
      ctx.font = '800 38px "Syne", sans-serif';
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffffff";
      const label = state.wave % 3 === 0 ? `WAVE ${state.wave} // BOSS: WARDEN MECH` : `WAVE ${state.wave} // HOSTILES INBOUND`;
      ctx.fillText(label, VIRTUAL_W * 0.5, 130);
    }
    ctx.restore();
  }

  // ===========================================================================
  // HUD & SPECTRUM SYNC
  // ===========================================================================
  const spectrumData = new Uint8Array(48);
  function updateHUD() {
    if (hudWaveEl) hudWaveEl.textContent = state.mode === "cinematic" ? "DEMO" : String(state.wave);
    if (hudScoreEl) hudScoreEl.textContent = state.score.toLocaleString();
    if (hudBestEl) hudBestEl.textContent = state.highScore.toLocaleString();
    if (hudComboEl) hudComboEl.textContent = `x${state.combo}`;
    if (hudHpBar) hudHpBar.style.width = `${clamp((player.hp / player.maxHp) * 100, 0, 100)}%`;
    if (hudFocusBar) hudFocusBar.style.width = `${clamp(player.focus, 0, 100)}%`;
    if (hudOdBar) hudOdBar.style.width = `${clamp(player.overdrive, 0, 100)}%`;
    if (btnGameOverdrive) btnGameOverdrive.classList.toggle("ready", player.overdrive >= 100);
    if (hudVoicesEl) {
      hudVoicesEl.textContent = audio.initialized
        ? audio.muted ? "MUTED" : `${audio.activeVoices} VOICES`
        : "STANDBY";
    }

    if (meterCtx) {
      const w = meterCanvas.width;
      const h = meterCanvas.height;
      meterCtx.clearRect(0, 0, w, h);
      const hasAudio = audio.getSpectrum(spectrumData);
      const accent = getThemeAccent();
      const bars = 20;
      const bw = (w - 8) / bars;
      for (let i = 0; i < bars; i++) {
        const val = hasAudio ? spectrumData[i] / 255 : 0.1;
        const bh = Math.max(2, val * (h - 6));
        meterCtx.fillStyle = i < 7 ? accent.danger : accent.primary;
        meterCtx.fillRect(4 + i * bw, h - 3 - bh, bw - 2, bh);
      }
    }
  }

  // ===========================================================================
  // MAIN LOOP
  // ===========================================================================
  let lastNow = performance.now();
  function tick(now) {
    const dtReal = Math.min(0.05, (now - lastNow) / 1000);
    lastNow = now;

    if (state.running && !state.paused) {
      if (state.mode === "game") {
        updateGame(dtReal);
      } else {
        updateCinematic(dtReal);
      }
      updateFX(dtReal);
    } else {
      updateFX(dtReal * 0.35);
    }

    audio.update(state.clockTime, dtReal, state.timeScale, state.running && !state.paused);
    render(dtReal);
    updateHUD();
    requestAnimationFrame(tick);
  }

  // ===========================================================================
  // LAUNCH / RESET / INPUT HANDLERS
  // ===========================================================================
  function startNewGame(mode = "game") {
    audio.init();
    clearPools();
    state.mode = mode;
    state.started = true;
    state.running = true;
    state.paused = false;
    state.gameOver = false;
    state.clockTime = 0;
    state.cineTime = 0;
    state.prevCineTime = 0;
    state.timeScale = 1.0;
    state.score = 0;
    state.combo = 1;
    state.comboTimer = 0;
    state.waveClearCooldown = 0;

    player.x = 340;
    player.y = GROUND_Y;
    player.vx = 0;
    player.vy = 0;
    player.hp = 100;
    player.focus = 100;
    player.overdrive = 35;
    player.jumpsLeft = 2;
    player.invuln = 0.5;
    resetScarf(player.x, player.y - 76);

    startOverlay?.classList.add("hidden");
    gameOverOverlay?.classList.add("hidden");
    audio.setPlaying(true);
    audio.resetSequencer(0);

    if (mode === "game") {
      startWave(1);
      if (btnSwitchMode) btnSwitchMode.textContent = "CINEMATIC SHORT";
    } else {
      audio.setIntensityOverride(null);
      if (btnSwitchMode) btnSwitchMode.textContent = "PLAY ARCADE MODE";
    }
    if (btnGamePause) btnGamePause.textContent = "PAUSE";
  }

  btnPlayGame?.addEventListener("click", () => startNewGame("game"));
  btnWatchDemo?.addEventListener("click", () => startNewGame("cinematic"));
  btnRetryGame?.addEventListener("click", () => startNewGame("game"));
  btnSwitchMode?.addEventListener("click", () => {
    startNewGame(state.mode === "game" ? "cinematic" : "game");
  });

  btnGamePause?.addEventListener("click", () => {
    if (!state.started || state.gameOver) return;
    state.paused = !state.paused;
    audio.setPlaying(!state.paused);
    btnGamePause.textContent = state.paused ? "RESUME" : "PAUSE";
  });

  btnGameSlowMo?.addEventListener("click", () => {
    state.manualBulletTime = !state.manualBulletTime;
    btnGameSlowMo.classList.toggle("active", state.manualBulletTime);
    if (audio.initialized) audio.playSlowMo(state.manualBulletTime);
  });

  btnGameMute?.addEventListener("click", () => {
    const next = !audio.muted;
    audio.setMuted(next);
    btnGameMute.textContent = next ? "MUTED" : "AUDIO: ON";
    btnGameMute.classList.toggle("active", next);
  });

  btnGameOverdrive?.addEventListener("click", triggerOverdrive);

  // Canvas mouse combat (Left Click = Slash, Right Click = Dash)
  canvas.addEventListener("mousedown", (e) => {
    if (!state.started || state.mode !== "game") return;
    if (e.button === 0) triggerSlash();
    else if (e.button === 2) triggerDash();
  });
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  // Touch / On-screen arcade buttons
  document.querySelectorAll("[data-game-key]").forEach((btn) => {
    const k = btn.dataset.gameKey;
    const press = (e) => {
      e.preventDefault();
      if (k === "Jump") triggerJump();
      else if (k === "Slash") triggerSlash();
      else if (k === "Dash") triggerDash();
      else if (k === "Overdrive") triggerOverdrive();
      else keys[k] = true;
    };
    const release = () => { keys[k] = false; };
    btn.addEventListener("mousedown", press);
    btn.addEventListener("touchstart", press, { passive: false });
    btn.addEventListener("mouseup", release);
    btn.addEventListener("mouseleave", release);
    btn.addEventListener("touchend", release);
  });

  // Volume sliders
  const syncVol = () => {
    audio.setVolumes({
      sfx: parseFloat(volSfxEl?.value || "0.85"),
      music: parseFloat(volMusicEl?.value || "0.72"),
      amb: parseFloat(volAmbEl?.value || "0.65")
    });
  };
  volSfxEl?.addEventListener("input", syncVol);
  volMusicEl?.addEventListener("input", syncVol);
  volAmbEl?.addEventListener("input", syncVol);

  // Keyboard controls (NEVER hijack typing inside inputs/textareas/terminal)
  function isTypingInForm(el) {
    if (!el) return false;
    const tag = el.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
  }

  window.addEventListener("keydown", (e) => {
    if (isTypingInForm(document.activeElement)) return;
    keys[e.code] = true;

    if (!state.started || state.mode !== "game" || !state.running || state.paused) return;

    if (e.code === "Space" || e.code === "KeyW" || e.code === "ArrowUp") {
      e.preventDefault();
      triggerJump();
    } else if (e.code === "KeyJ") {
      e.preventDefault();
      triggerSlash();
    } else if (e.code === "KeyK") {
      e.preventDefault();
      triggerDash();
    } else if (e.code === "KeyQ") {
      e.preventDefault();
      triggerOverdrive();
    } else if (e.code === "ArrowDown" || e.code === "ArrowLeft" || e.code === "ArrowRight") {
      e.preventDefault();
    }
  });

  window.addEventListener("keyup", (e) => {
    keys[e.code] = false;
  });

  // Expose quick launch hook for TONMOY//SH terminal (`game` / `play`)
  window.launchNeonRoninGame = () => {
    document.getElementById("combat-game")?.scrollIntoView({ behavior: "smooth", block: "center" });
    if (!state.started) startNewGame("game");
  };

  resetScarf(player.x, player.y - 76);
  requestAnimationFrame(tick);
})();
