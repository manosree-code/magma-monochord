(() => {
  const canvas = document.getElementById("scene");
  const ctx = canvas.getContext("2d");

  const comboBox = document.getElementById("comboBox");
  const comboCountEl = document.getElementById("comboCount");
  const lavaToggle = document.getElementById("lavaToggle");
  const emberToggle = document.getElementById("emberToggle");
  const audioToggle = document.getElementById("audioToggle");

  const WORLD_W = 1440;
  const WORLD_H = 810;
  const FLOOR_Y = 635;
  const LAVA_Y = 708;

  const state = {
    time: 0,
    dt: 0.016,
    lavaLevel: 2, // 0: low, 1: medium, 2: high
    embersOn: true,
    shake: 0,
    hitstop: 0,
    combo: 0,
    comboTimer: 0,
    audioOn: false,
    audioCtx: null,
    audioGain: null,
  };

  // Input state
  const keys = new Set();
  window.addEventListener("keydown", (e) => {
    const k = e.key.toLowerCase();
    if (["arrowleft", "arrowright", "arrowup", "arrowdown", " "].includes(k)) {
      e.preventDefault();
    }
    if (!keys.has(k)) {
      if (k === "j") triggerAttack();
      if (k === "shift") triggerDash();
      if (k === "w" || k === "arrowup" || k === " ") {
        player.jumpBuffer = 0.14;
      }
      if (k === "s" || k === "arrowdown") {
        player.dropTimer = 0.22;
      }
    }
    keys.add(k);
  });
  window.addEventListener("keyup", (e) => {
    const k = e.key.toLowerCase();
    keys.delete(k);
    // Variable jump height: releasing jump early cuts upward speed
    if ((k === "w" || k === "arrowup" || k === " ") && player.vy < -240) {
      player.vy *= 0.55;
    }
  });
  canvas.addEventListener("pointerdown", () => triggerAttack());

  // UI buttons
  const lavaLabels = ["Lava: Low", "Lava: Med", "Lava: High"];
  lavaToggle.addEventListener("click", () => {
    state.lavaLevel = (state.lavaLevel + 1) % 3;
    lavaToggle.textContent = lavaLabels[state.lavaLevel];
  });
  emberToggle.addEventListener("click", () => {
    state.embersOn = !state.embersOn;
    emberToggle.textContent = state.embersOn ? "Embers: On" : "Embers: Off";
  });
  audioToggle.addEventListener("click", () => {
    toggleAudio();
  });

  function toggleAudio() {
    if (!state.audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ac = new AC();
      const bufferSize = ac.sampleRate * 2;
      const noiseBuffer = ac.createBuffer(1, bufferSize, ac.sampleRate);
      const out = noiseBuffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        out[i] = (lastOut + 0.02 * white) / 1.02;
        lastOut = out[i];
        out[i] *= 3.2;
      }
      const noise = ac.createBufferSource();
      noise.buffer = noiseBuffer;
      noise.loop = true;

      const filter = ac.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 180;

      const gain = ac.createGain();
      gain.gain.value = 0.0;

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(ac.destination);
      noise.start();

      state.audioCtx = ac;
      state.audioGain = gain;
    }

    if (state.audioCtx.state === "suspended") {
      state.audioCtx.resume();
    }
    state.audioOn = !state.audioOn;
    state.audioGain.gain.setTargetAtTime(
      state.audioOn ? 0.22 : 0.0,
      state.audioCtx.currentTime,
      0.25
    );
    audioToggle.textContent = state.audioOn ? "Sound: On" : "Sound: Off";
  }

  function playHitSound() {
    if (!state.audioOn || !state.audioCtx) return;
    const ac = state.audioCtx;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(190 + Math.random() * 60, ac.currentTime);
    osc.frequency.exponentialRampToValueAtTime(48, ac.currentTime + 0.14);
    g.gain.setValueAtTime(0.18, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.16);
    osc.connect(g);
    g.connect(ac.destination);
    osc.start();
    osc.stop(ac.currentTime + 0.17);
  }

  // Deterministic PRNG for procedural scenery
  function mulberry32(seed) {
    let a = seed;
    return () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const rng = mulberry32(4207);

  // Scenery data
  const backColumns = [];
  for (let x = -20; x < WORLD_W + 40; x += 56) {
    backColumns.push({
      x,
      w: 38 + rng() * 24,
      top: 40 + rng() * 110,
      shade: rng(),
      cracks: rng() > 0.55,
    });
  }

  const leftWallCols = [];
  for (let i = 0; i < 6; i++) {
    leftWallCols.push({
      x: i * 32 - 8,
      w: 36 + rng() * 10,
      h: 220 + rng() * 340,
      offsetY: (i % 2) * 18,
      glow: rng() > 0.45,
    });
  }

  const rightWallCols = [];
  for (let i = 0; i < 6; i++) {
    rightWallCols.push({
      x: WORLD_W - 180 + i * 32,
      w: 36 + rng() * 10,
      h: 220 + rng() * 340,
      offsetY: (i % 2) * 16,
      glow: rng() > 0.45,
    });
  }

  const stalactites = [];
  for (let x = 35; x < WORLD_W - 20; x += 48 + rng() * 54) {
    stalactites.push({
      x,
      w: 20 + rng() * 26,
      h: 48 + rng() * 92,
      drip: rng() > 0.72,
      phase: rng() * Math.PI * 2,
    });
  }

  const lavaFalls = [
    { x: 255, w: 18, top: 200, phase: 0.4 },
    { x: 720, w: 14, top: 170, phase: 2.1 },
    { x: 1185, w: 20, top: 210, phase: 1.2 },
  ];

  const braziers = [
    { x: 345, y: FLOOR_Y - 125 },
    { x: 1095, y: FLOOR_Y - 125 },
  ];

  const crystals = [
    { x: 215, y: FLOOR_Y - 26, s: 1.0, angle: -0.25 },
    { x: 235, y: FLOOR_Y - 18, s: 0.7, angle: 0.22 },
    { x: 1210, y: FLOOR_Y - 28, s: 1.05, angle: 0.18 },
    { x: 1232, y: FLOOR_Y - 16, s: 0.65, angle: -0.28 },
  ];

  const lavaCracks = [];
  for (let i = 0; i < 8; i++) {
    lavaCracks.push({
      x: 240 + i * 125 + (rng() - 0.5) * 40,
      w: 36 + rng() * 34,
      phase: rng() * Math.PI * 2,
    });
  }

  // Platforms (basalt training ledges)
  const platforms = [
    { x: 320, y: 475, w: 190, h: 24 },
    { x: 930, y: 475, w: 190, h: 24 },
  ];

  // Training dummies
  const dummies = [
    { x: 540, y: FLOOR_Y, angle: 0, vel: 0, flash: 0, hpPulse: 0 },
    { x: 900, y: FLOOR_Y, angle: 0, vel: 0, flash: 0, hpPulse: 0 },
  ];

  // Player (agile volcanic trainee)
  const player = {
    x: 720,
    y: FLOOR_Y,
    vx: 0,
    vy: 0,
    facing: 1,
    grounded: true,
    wasGrounded: true,
    coyoteTimer: 0,
    jumpBuffer: 0,
    dropTimer: 0,
    squashX: 1,
    squashY: 1,
    tilt: 0,
    attackTimer: 0,
    attackCooldown: 0,
    dashTimer: 0,
    dashCooldown: 0,
    walkPhase: 0,
    afterimages: [],
  };

  // Particles: embers, sparks, lava bubbles
  const embers = [];
  for (let i = 0; i < 85; i++) {
    embers.push(createEmber(true));
  }
  function createEmber(randomY = false) {
    return {
      x: rng() * WORLD_W,
      y: randomY ? rng() * WORLD_H : LAVA_Y + rng() * 40,
      r: 1.2 + rng() * 2.6,
      vx: (rng() - 0.5) * 28,
      vy: -(24 + rng() * 68),
      life: rng() * 1,
      speed: 0.14 + rng() * 0.25,
      hue: rng() > 0.4 ? "#ff8c38" : "#ffd26a",
    };
  }

  const sparks = [];
  const bubbles = [];
  for (let i = 0; i < 14; i++) {
    bubbles.push({
      x: 160 + rng() * (WORLD_W - 320),
      r: 4 + rng() * 9,
      phase: rng() * Math.PI * 2,
      speed: 0.8 + rng() * 1.4,
    });
  }

  function spawnSparks(x, y, dir, count = 14) {
    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * 1.6;
      const spd = 120 + Math.random() * 280;
      sparks.push({
        x,
        y,
        vx: Math.cos(spread) * spd * dir + (Math.random() - 0.5) * 80,
        vy: Math.sin(spread) * spd - 90 - Math.random() * 120,
        life: 0.35 + Math.random() * 0.35,
        maxLife: 0.7,
        r: 1.8 + Math.random() * 2.8,
        color: Math.random() > 0.35 ? "#ffcf66" : "#ff6a26",
      });
    }
  }

  function triggerJump() {
    player.vy = -610;
    player.grounded = false;
    player.coyoteTimer = 0;
    player.jumpBuffer = 0;
    player.squashX = 0.82;
    player.squashY = 1.22;
    spawnSparks(player.x, player.y - 4, 1, 7);
  }

  function triggerDash() {
    if (player.dashCooldown > 0) return;
    player.dashTimer = 0.16;
    player.dashCooldown = 0.55;
    player.vx = player.facing * 720;
    spawnSparks(player.x, player.y - 36, -player.facing, 10);
  }

  function triggerAttack() {
    if (player.attackCooldown > 0) return;
    player.attackTimer = 0.2;
    player.attackCooldown = 0.28;

    const hitX = player.x + player.facing * 56;
    const hitY = player.y - 42;
    let hitAny = false;

    for (const d of dummies) {
      const dx = d.x - hitX;
      const dy = (d.y - 48) - hitY;
      if (Math.abs(dx) < 62 && Math.abs(dy) < 70) {
        hitAny = true;
        d.vel += player.facing * 12.5;
        d.flash = 1.0;
        d.hpPulse = 1.0;
        spawnSparks(d.x, d.y - 52, player.facing, 18);
      }
    }

    if (hitAny) {
      state.shake = 7;
      state.hitstop = 0.04;
      state.combo += 1;
      state.comboTimer = 2.6;
      comboCountEl.textContent = String(state.combo);
      comboBox.classList.add("active");
      playHitSound();
    }
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
  }
  window.addEventListener("resize", resize);
  resize();

  function update(dt) {
    if (state.hitstop > 0) {
      state.hitstop -= dt;
      return;
    }

    state.time += dt;
    state.shake = Math.max(0, state.shake - dt * 28);

    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) {
        state.combo = 0;
        comboBox.classList.remove("active");
      }
    }

    // Player smooth movement with acceleration, deceleration & air control
    const left = keys.has("a") || keys.has("arrowleft");
    const right = keys.has("d") || keys.has("arrowright");
    const down = keys.has("s") || keys.has("arrowdown");
    const moveDir = (right ? 1 : 0) - (left ? 1 : 0);

    if (player.dropTimer > 0) player.dropTimer -= dt;
    if (player.jumpBuffer > 0) player.jumpBuffer -= dt;

    if (player.dashTimer > 0) {
      player.dashTimer -= dt;
      if (Math.random() > 0.3) {
        player.afterimages.push({
          x: player.x,
          y: player.y,
          facing: player.facing,
          alpha: 0.55,
        });
      }
    } else {
      const maxSpeed = 370;
      const accel = player.grounded ? 16 : 9.5;
      const decel = player.grounded ? 18 : 6;
      const targetVx = moveDir * maxSpeed;
      const rate = moveDir !== 0 ? accel : decel;
      player.vx += (targetVx - player.vx) * Math.min(1, dt * rate);

      if (Math.abs(player.vx) < 4 && moveDir === 0) player.vx = 0;

      if (moveDir !== 0) {
        player.facing = moveDir;
        player.walkPhase += dt * (9 + Math.abs(player.vx) * 0.012);
      } else if (player.grounded) {
        player.walkPhase *= 0.88;
      }
    }

    // Smooth leaning tilt and squash/stretch recovery
    const targetTilt = (player.vx / 370) * 0.14;
    player.tilt += (targetTilt - player.tilt) * Math.min(1, dt * 12);
    player.squashX += (1 - player.squashX) * Math.min(1, dt * 14);
    player.squashY += (1 - player.squashY) * Math.min(1, dt * 14);

    if (player.dashCooldown > 0) player.dashCooldown -= dt;
    if (player.attackTimer > 0) player.attackTimer -= dt;
    if (player.attackCooldown > 0) player.attackCooldown -= dt;

    // Coyote time & jump buffer
    if (player.grounded) {
      player.coyoteTimer = 0.11;
    } else if (player.coyoteTimer > 0) {
      player.coyoteTimer -= dt;
    }

    if (player.jumpBuffer > 0 && player.coyoteTimer > 0) {
      triggerJump();
    }

    const prevY = player.y;
    const gravity = down && !player.grounded ? 2100 : 1480;
    player.vy = Math.min(980, player.vy + gravity * dt);
    player.x += player.vx * dt;
    player.y += player.vy * dt;

    // Room bounds
    player.x = Math.max(210, Math.min(WORLD_W - 210, player.x));

    // Platform collisions (one-way from above, droppable with S/Down)
    player.wasGrounded = player.grounded;
    player.grounded = false;
    if (player.dropTimer <= 0) {
      for (const p of platforms) {
        if (
          player.vy >= 0 &&
          prevY <= p.y + 8 &&
          player.y >= p.y &&
          player.x >= p.x - 16 &&
          player.x <= p.x + p.w + 16
        ) {
          player.y = p.y;
          player.vy = 0;
          player.grounded = true;
        }
      }
    }

    // Main floor collision
    if (player.y >= FLOOR_Y) {
      player.y = FLOOR_Y;
      player.vy = 0;
      player.grounded = true;
    }

    // Landing squash & spark puff
    if (player.grounded && !player.wasGrounded) {
      player.squashX = 1.2;
      player.squashY = 0.82;
      spawnSparks(player.x, player.y - 2, player.facing, 6);
    }

    // Afterimages
    for (let i = player.afterimages.length - 1; i >= 0; i--) {
      player.afterimages[i].alpha -= dt * 2.8;
      if (player.afterimages[i].alpha <= 0) player.afterimages.splice(i, 1);
    }

    // Training dummies spring physics
    for (const d of dummies) {
      const spring = -d.angle * 38;
      const damp = -d.vel * 5.2;
      d.vel += (spring + damp) * dt;
      d.angle += d.vel * dt;
      d.flash = Math.max(0, d.flash - dt * 5);
      d.hpPulse = Math.max(0, d.hpPulse - dt * 2.5);
    }

    // Embers
    const lavaMult = [0.45, 0.78, 1.15][state.lavaLevel];
    if (state.embersOn) {
      for (const e of embers) {
        e.x += (e.vx + Math.sin(state.time * 2 + e.life * 6) * 18) * dt;
        e.y += e.vy * dt * (0.7 + lavaMult * 0.4);
        e.life -= e.speed * dt;
        if (e.life <= 0 || e.y < -10) {
          Object.assign(e, createEmber(false));
          e.life = 1;
        }
      }
    }

    // Sparks
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.vy += 640 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt;
      if (s.life <= 0) sparks.splice(i, 1);
    }
  }

  function drawBackground(lavaMult) {
    // Deep cavern sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, WORLD_H);
    sky.addColorStop(0, "#12080a");
    sky.addColorStop(0.45, "#230e0d");
    sky.addColorStop(0.78, "#47170e");
    sky.addColorStop(1, "#8f270c");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Distant volcanic arch glow
    const archGlow = ctx.createRadialGradient(
      WORLD_W * 0.5,
      LAVA_Y - 40,
      40,
      WORLD_W * 0.5,
      LAVA_Y - 40,
      620
    );
    const pulse = 0.85 + Math.sin(state.time * 2.1) * 0.12;
    archGlow.addColorStop(0, `rgba(255, 118, 32, ${0.42 * lavaMult * pulse})`);
    archGlow.addColorStop(0.5, `rgba(180, 46, 16, ${0.22 * lavaMult})`);
    archGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = archGlow;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Distant basalt columns (parallax depth)
    for (const c of backColumns) {
      const shade = Math.floor(20 + c.shade * 18);
      ctx.fillStyle = `rgb(${shade + 8}, ${shade - 2}, ${shade})`;
      ctx.fillRect(c.x, c.top, c.w, WORLD_H - c.top);

      // Subtle rim highlight from lava below
      const rim = ctx.createLinearGradient(0, LAVA_Y - 260, 0, LAVA_Y);
      rim.addColorStop(0, "rgba(255, 95, 30, 0)");
      rim.addColorStop(1, `rgba(255, 102, 34, ${0.14 * lavaMult})`);
      ctx.fillStyle = rim;
      ctx.fillRect(c.x + 2, LAVA_Y - 260, 4, 260);

      // Optional glowing fissure in background column
      if (c.cracks) {
        ctx.strokeStyle = `rgba(255, 112, 32, ${0.22 * lavaMult * pulse})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(c.x + c.w * 0.4, c.top + 80);
        ctx.lineTo(c.x + c.w * 0.65, c.top + 160);
        ctx.lineTo(c.x + c.w * 0.45, c.top + 250);
        ctx.stroke();
      }
    }

    // Grand stone training arch in midground
    ctx.strokeStyle = "#1d1213";
    ctx.lineWidth = 48;
    ctx.beginPath();
    ctx.arc(WORLD_W * 0.5, 560, 390, Math.PI, 0, false);
    ctx.stroke();

    ctx.strokeStyle = `rgba(255, 118, 42, ${0.2 * lavaMult * pulse})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(WORLD_W * 0.5, 560, 368, Math.PI, 0, false);
    ctx.stroke();
  }

  function drawLavaFalls(lavaMult) {
    for (const f of lavaFalls) {
      const grad = ctx.createLinearGradient(f.x, f.top, f.x, LAVA_Y);
      grad.addColorStop(0, `rgba(255, 180, 70, ${0.85 * lavaMult})`);
      grad.addColorStop(0.5, `rgba(255, 92, 24, ${0.8 * lavaMult})`);
      grad.addColorStop(1, `rgba(255, 150, 42, ${0.95 * lavaMult})`);
      ctx.fillStyle = grad;

      const wobble = Math.sin(state.time * 4.5 + f.phase) * 2.5;
      ctx.fillRect(f.x - f.w / 2 + wobble * 0.4, f.top, f.w, LAVA_Y - f.top);

      // Hot core stream
      ctx.fillStyle = `rgba(255, 242, 160, ${0.55 * lavaMult})`;
      ctx.fillRect(f.x - f.w * 0.18 + wobble * 0.6, f.top, f.w * 0.36, LAVA_Y - f.top);

      // Splash glow at lava surface
      const splash = ctx.createRadialGradient(f.x, LAVA_Y, 4, f.x, LAVA_Y, 56);
      splash.addColorStop(0, `rgba(255, 220, 120, ${0.75 * lavaMult})`);
      splash.addColorStop(1, "rgba(255, 80, 10, 0)");
      ctx.fillStyle = splash;
      ctx.beginPath();
      ctx.arc(f.x, LAVA_Y, 56, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawWallsAndCeiling(lavaMult) {
    // Ceiling rock mass
    ctx.fillStyle = "#10090a";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(WORLD_W, 0);
    ctx.lineTo(WORLD_W, 72);
    for (let x = WORLD_W; x >= 0; x -= 90) {
      const y = 62 + Math.sin(x * 0.015) * 20;
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();

    // Stalactites
    for (const s of stalactites) {
      ctx.fillStyle = "#180d0e";
      ctx.beginPath();
      ctx.moveTo(s.x - s.w / 2, 40);
      ctx.lineTo(s.x + s.w / 2, 40);
      ctx.lineTo(s.x, 40 + s.h);
      ctx.closePath();
      ctx.fill();

      // Warm underside tint
      ctx.strokeStyle = `rgba(255, 110, 38, ${0.18 * lavaMult})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(s.x, 40 + s.h);
      ctx.lineTo(s.x + s.w * 0.35, 40 + s.h * 0.3);
      ctx.stroke();

      if (s.drip) {
        const t = (state.time * 0.8 + s.phase) % 1;
        const dy = 40 + s.h + t * 220;
        ctx.fillStyle = `rgba(255, 175, 72, ${(1 - t) * 0.9 * lavaMult})`;
        ctx.beginPath();
        ctx.arc(s.x, dy, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Left & Right Hexagonal Basalt Walls
    const drawBasaltGroup = (cols, side) => {
      for (const c of cols) {
        const y = WORLD_H - c.h - c.offsetY;
        const grad = ctx.createLinearGradient(c.x, y, c.x + c.w, y);
        if (side === "left") {
          grad.addColorStop(0, "#120a0b");
          grad.addColorStop(0.75, "#261617");
          grad.addColorStop(1, "#3b1d17");
        } else {
          grad.addColorStop(0, "#3b1d17");
          grad.addColorStop(0.25, "#261617");
          grad.addColorStop(1, "#120a0b");
        }
        ctx.fillStyle = grad;
        ctx.fillRect(c.x, y, c.w, WORLD_H - y);

        // Hexagonal bevel top
        ctx.fillStyle = "#331e1d";
        ctx.beginPath();
        ctx.moveTo(c.x, y + 10);
        ctx.lineTo(c.x + c.w * 0.5, y);
        ctx.lineTo(c.x + c.w, y + 10);
        ctx.lineTo(c.x + c.w * 0.5, y + 20);
        ctx.closePath();
        ctx.fill();

        // Lava glow seams
        if (c.glow) {
          ctx.fillStyle = `rgba(255, 118, 36, ${0.28 * lavaMult})`;
          ctx.fillRect(
            side === "left" ? c.x + c.w - 3 : c.x,
            y + 20,
            2,
            c.h - 40
          );
        }
      }
    };

    drawBasaltGroup(leftWallCols, "left");
    drawBasaltGroup(rightWallCols, "right");
  }

  function drawCrystals(lavaMult) {
    for (const cr of crystals) {
      ctx.save();
      ctx.translate(cr.x, cr.y);
      ctx.rotate(cr.angle);
      ctx.scale(cr.s, cr.s);

      const g = ctx.createRadialGradient(0, -14, 2, 0, -14, 38);
      g.addColorStop(0, `rgba(255, 140, 50, ${0.42 * lavaMult})`);
      g.addColorStop(1, "rgba(255, 80, 20, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, -14, 38, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#ff8533";
      ctx.beginPath();
      ctx.moveTo(0, -34);
      ctx.lineTo(10, -8);
      ctx.lineTo(6, 16);
      ctx.lineTo(-6, 16);
      ctx.lineTo(-10, -8);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#ffd899";
      ctx.beginPath();
      ctx.moveTo(0, -34);
      ctx.lineTo(4, -10);
      ctx.lineTo(-2, 12);
      ctx.lineTo(-7, -8);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }
  }

  function drawBraziers(lavaMult) {
    for (const b of braziers) {
      // Chain from ceiling
      ctx.strokeStyle = "#2b1c1a";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(b.x, 40);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      // Pillar stand
      ctx.fillStyle = "#1c1111";
      ctx.fillRect(b.x - 10, b.y + 18, 20, FLOOR_Y - (b.y + 18));

      // Iron bowl
      ctx.fillStyle = "#2f1b17";
      ctx.beginPath();
      ctx.moveTo(b.x - 28, b.y);
      ctx.lineTo(b.x + 28, b.y);
      ctx.lineTo(b.x + 18, b.y + 20);
      ctx.lineTo(b.x - 18, b.y + 20);
      ctx.closePath();
      ctx.fill();

      // Fire glow
      const flicker = Math.sin(state.time * 12 + b.x) * 4;
      const fireGlow = ctx.createRadialGradient(b.x, b.y - 12, 4, b.x, b.y - 12, 85);
      fireGlow.addColorStop(0, `rgba(255, 195, 90, ${0.55 * lavaMult})`);
      fireGlow.addColorStop(0.5, `rgba(255, 86, 20, ${0.22 * lavaMult})`);
      fireGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = fireGlow;
      ctx.beginPath();
      ctx.arc(b.x, b.y - 12, 85, 0, Math.PI * 2);
      ctx.fill();

      // Flame tongue
      ctx.fillStyle = "#ff7b24";
      ctx.beginPath();
      ctx.moveTo(b.x - 16, b.y);
      ctx.quadraticCurveTo(b.x - 6, b.y - 34 + flicker, b.x, b.y - 44 - flicker);
      ctx.quadraticCurveTo(b.x + 8, b.y - 28 - flicker, b.x + 16, b.y);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#ffe082";
      ctx.beginPath();
      ctx.moveTo(b.x - 8, b.y);
      ctx.quadraticCurveTo(b.x, b.y - 24 + flicker, b.x + 8, b.y);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawFloorAndPlatforms(lavaMult) {
    // Floating basalt platforms
    for (const p of platforms) {
      ctx.fillStyle = "#1f1212";
      ctx.fillRect(p.x, p.y, p.w, p.h);
      ctx.fillStyle = "#3a221d";
      ctx.fillRect(p.x, p.y, p.w, 6);
      // Warm rim under platform
      ctx.fillStyle = `rgba(255, 112, 34, ${0.42 * lavaMult})`;
      ctx.fillRect(p.x + 6, p.y + p.h - 3, p.w - 12, 3);
    }

    // Main training arena bridge floor
    const bridgeX = 180;
    const bridgeW = WORLD_W - 360;
    const bridgeH = 52;

    const floorGrad = ctx.createLinearGradient(0, FLOOR_Y, 0, FLOOR_Y + bridgeH);
    floorGrad.addColorStop(0, "#3a211d");
    floorGrad.addColorStop(0.25, "#241414");
    floorGrad.addColorStop(1, "#140b0c");
    ctx.fillStyle = floorGrad;
    ctx.fillRect(bridgeX, FLOOR_Y, bridgeW, bridgeH);

    // Carved stone tiles along top edge
    ctx.strokeStyle = "#12090a";
    ctx.lineWidth = 2;
    for (let x = bridgeX + 60; x < bridgeX + bridgeW; x += 68) {
      ctx.beginPath();
      ctx.moveTo(x, FLOOR_Y);
      ctx.lineTo(x, FLOOR_Y + 20);
      ctx.stroke();
    }

    // Glowing magma cracks along floor side
    for (const cr of lavaCracks) {
      const pulse = 0.65 + Math.sin(state.time * 3 + cr.phase) * 0.35;
      ctx.strokeStyle = `rgba(255, 128, 36, ${0.65 * lavaMult * pulse})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(cr.x, FLOOR_Y + 12);
      ctx.lineTo(cr.x + cr.w * 0.4, FLOOR_Y + 28);
      ctx.lineTo(cr.x + cr.w, FLOOR_Y + 46);
      ctx.stroke();
    }

    // Top lava-lit edge highlight
    ctx.fillStyle = `rgba(255, 160, 72, ${0.28 * lavaMult})`;
    ctx.fillRect(bridgeX, FLOOR_Y, bridgeW, 2);

    // Support pillars dipping into lava
    for (const px of [240, 560, 880, 1200]) {
      ctx.fillStyle = "#180d0e";
      ctx.fillRect(px - 22, FLOOR_Y + bridgeH - 4, 44, WORLD_H - (FLOOR_Y + bridgeH) + 10);
      ctx.fillStyle = `rgba(255, 108, 32, ${0.24 * lavaMult})`;
      ctx.fillRect(px - 22, LAVA_Y - 36, 4, 38);
      ctx.fillRect(px + 18, LAVA_Y - 36, 4, 38);
    }
  }

  function drawLavaPool(lavaMult) {
    // Glowing lava surface wave
    const grad = ctx.createLinearGradient(0, LAVA_Y - 6, 0, WORLD_H);
    grad.addColorStop(0, `rgba(255, 224, 112, ${Math.min(1, 0.9 * lavaMult)})`);
    grad.addColorStop(0.22, `rgba(255, 106, 26, ${Math.min(1, 0.95 * lavaMult)})`);
    grad.addColorStop(0.65, "#9c2208");
    grad.addColorStop(1, "#450d05");

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, WORLD_H);
    for (let x = 0; x <= WORLD_W; x += 28) {
      const wave =
        Math.sin(x * 0.018 + state.time * 2.4) * 5 +
        Math.cos(x * 0.042 - state.time * 3.1) * 2.5;
      ctx.lineTo(x, LAVA_Y + wave);
    }
    ctx.lineTo(WORLD_W, WORLD_H);
    ctx.closePath();
    ctx.fill();

    // Bright surface highlight band
    ctx.strokeStyle = `rgba(255, 240, 175, ${0.72 * lavaMult})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = 0; x <= WORLD_W; x += 28) {
      const wave =
        Math.sin(x * 0.018 + state.time * 2.4) * 5 +
        Math.cos(x * 0.042 - state.time * 3.1) * 2.5;
      if (x === 0) ctx.moveTo(x, LAVA_Y + wave);
      else ctx.lineTo(x, LAVA_Y + wave);
    }
    ctx.stroke();

    // Lava bubbles
    for (const b of bubbles) {
      const cyc = (state.time * b.speed + b.phase) % 2.4;
      if (cyc < 1.1) {
        const t = cyc / 1.1;
        const r = b.r * Math.sin(t * Math.PI);
        ctx.fillStyle = `rgba(255, 215, 110, ${(1 - t * 0.5) * lavaMult})`;
        ctx.beginPath();
        ctx.arc(b.x, LAVA_Y + 4 - r * 0.4, r, Math.PI, 0, false);
        ctx.fill();
      }
    }
  }

  function drawDummies() {
    for (const d of dummies) {
      ctx.save();
      ctx.translate(d.x, d.y);

      // Base pedestal
      ctx.fillStyle = "#2b1a18";
      ctx.fillRect(-20, -10, 40, 10);

      // Rotating dummy post
      ctx.rotate(d.angle);

      const hitTint = d.flash > 0 ? "#ffd99a" : "#6c4832";
      // Main pole
      ctx.fillStyle = "#3f261c";
      ctx.fillRect(-6, -92, 12, 86);

      // Crossbar arms
      ctx.fillStyle = hitTint;
      ctx.fillRect(-32, -68, 64, 12);

      // Torso target cylinder
      ctx.fillStyle = d.flash > 0 ? "#ffe5b4" : "#87593d";
      ctx.fillRect(-16, -78, 32, 42);

      // Painted training target ring
      ctx.strokeStyle = d.flash > 0 ? "#fff5d6" : "#ff6b2b";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, -57, 10, 0, Math.PI * 2);
      ctx.stroke();

      // Head
      ctx.fillStyle = hitTint;
      ctx.beginPath();
      ctx.arc(0, -96, 13, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  function drawPlayerSilhouette(x, y, facing, alpha = 1, isAttacking = false) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.rotate(player.tilt * alpha);
    ctx.scale(facing * (alpha === 1 ? player.squashX : 1), alpha === 1 ? player.squashY : 1);

    const speedRatio = Math.min(1, Math.abs(player.vx) / 260);
    const breath = Math.sin(state.time * 3.2) * 1.4;
    const bob = player.grounded ? Math.sin(player.walkPhase) * 2.8 * speedRatio + breath * (1 - speedRatio) : 0;

    // Animated flowing scarf tail
    const scarfWave = Math.sin(state.time * 8) * 4;
    ctx.fillStyle = "#e04f1e";
    ctx.beginPath();
    ctx.moveTo(-6, -61 + bob);
    ctx.quadraticCurveTo(
      -20 - speedRatio * 18,
      -54 + scarfWave + bob,
      -30 - speedRatio * 24,
      -42 + scarfWave * 1.4 + bob
    );
    ctx.lineTo(-24 - speedRatio * 18, -36 + scarfWave + bob);
    ctx.quadraticCurveTo(-16, -48 + bob, -2, -55 + bob);
    ctx.closePath();
    ctx.fill();

    // Cloak
    ctx.fillStyle = "#160d10";
    ctx.beginPath();
    ctx.moveTo(-6, -64 + bob);
    ctx.lineTo(-22 - Math.abs(player.vx) * 0.03, -12 + bob);
    ctx.lineTo(8, -24 + bob);
    ctx.closePath();
    ctx.fill();

    // Legs
    const legSwing = player.grounded ? Math.sin(player.walkPhase) * 11 * speedRatio : 8;
    ctx.strokeStyle = "#1f1214";
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-2, -26 + bob);
    ctx.lineTo(-4 - legSwing, -3);
    ctx.moveTo(4, -26 + bob);
    ctx.lineTo(6 + legSwing, -3);
    ctx.stroke();

    // Torso
    ctx.fillStyle = "#2b191a";
    ctx.fillRect(-10, -62 + bob, 20, 38);

    // Scarf collar accent
    ctx.fillStyle = "#ff6b2b";
    ctx.fillRect(-11, -64 + bob, 22, 6);

    // Head
    ctx.fillStyle = "#1b1012";
    ctx.beginPath();
    ctx.arc(0, -76 + bob, 11, 0, Math.PI * 2);
    ctx.fill();

    // Glowing eye visor
    ctx.fillStyle = "#ffd166";
    ctx.fillRect(3, -78 + bob, 6, 3);

    // Slash arc when attacking
    if (isAttacking) {
      const progress = 1 - player.attackTimer / 0.2;
      ctx.strokeStyle = `rgba(255, 222, 128, ${1 - progress * 0.6})`;
      ctx.lineWidth = 10 * (1 - progress * 0.5);
      ctx.beginPath();
      ctx.arc(16, -46, 56, -0.95, 0.75);
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 102, 28, ${0.8 - progress * 0.5})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(16, -46, 62, -0.85, 0.65);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawParticles() {
    if (state.embersOn) {
      for (const e of embers) {
        const a = Math.max(0, Math.min(1, Math.sin(e.life * Math.PI)));
        ctx.globalAlpha = a * 0.85;
        ctx.fillStyle = e.hue;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    for (const s of sparks) {
      const a = Math.max(0, s.life / s.maxLife);
      ctx.globalAlpha = a;
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r * a + 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawVignette() {
    const v = ctx.createRadialGradient(
      WORLD_W * 0.5,
      WORLD_H * 0.5,
      WORLD_W * 0.28,
      WORLD_W * 0.5,
      WORLD_H * 0.5,
      WORLD_W * 0.65
    );
    v.addColorStop(0, "rgba(0, 0, 0, 0)");
    v.addColorStop(1, "rgba(8, 3, 4, 0.62)");
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  }

  function render() {
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Cover-fit virtual 1440x810 world into viewport
    const scale = Math.max(w / WORLD_W, h / WORLD_H);
    const ox = (w - WORLD_W * scale) / 2;
    const oy = (h - WORLD_H * scale) / 2;

    const sx = (Math.random() - 0.5) * state.shake * 2;
    const sy = (Math.random() - 0.5) * state.shake * 2;

    ctx.save();
    ctx.translate(ox + sx * scale, oy + sy * scale);
    ctx.scale(scale, scale);

    const lavaMult = [0.45, 0.78, 1.15][state.lavaLevel];

    drawBackground(lavaMult);
    drawLavaFalls(lavaMult);
    drawWallsAndCeiling(lavaMult);
    drawCrystals(lavaMult);
    drawBraziers(lavaMult);
    drawFloorAndPlatforms(lavaMult);
    drawDummies();

    // Afterimages
    for (const img of player.afterimages) {
      drawPlayerSilhouette(img.x, img.y, img.facing, img.alpha * 0.5, false);
    }
    drawPlayerSilhouette(
      player.x,
      player.y,
      player.facing,
      1,
      player.attackTimer > 0
    );

    drawLavaPool(lavaMult);
    drawParticles();
    drawVignette();

    ctx.restore();
  }

  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  requestAnimationFrame(loop);
})();
