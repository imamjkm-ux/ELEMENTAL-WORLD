/* ==========================================================
   JKM: ELEMENTAL WORLD  -  TAHAP 1
   Dunia pulau 3D, karakter sementara, kamera third-person,
   joystick virtual, jalan/lari, lompat, HUD.

   Arsitektur: setiap bagian game adalah "sistem" terpisah
   yang didaftarkan lewat Game.register(). Sistem baru
   (Elemental, Combat, Progress, Quest, dst.) nanti cukup
   ditambahkan di bagian "DAFTAR SISTEM" paling bawah tanpa
   mengubah sistem yang sudah ada.

   Sistem punya dua fungsi opsional:
     init(game)         dipanggil sekali saat game dibuat
     update(dt, game)   dipanggil tiap frame (dt dalam detik)
   ========================================================== */
'use strict';

(function () {

  function showError(msg) {
    var loading = document.getElementById('loading');
    if (loading) loading.style.display = 'none';
    var text = document.getElementById('errorText');
    if (text && msg) text.textContent = msg;
    document.getElementById('errorBox').style.display = 'flex';
  }

  if (typeof THREE === 'undefined') { showError(); return; }

  /* ========================================================
     CONFIG - semua angka penting ada di sini
     ======================================================== */
  const Config = {
    seed: 20260101,
    islandRadius: 100,
    meshSize: 260,
    meshSegments: 110,
    walkableMin: 0.2,          // tinggi minimum yang boleh diinjak (di bawah itu = air)
    treeCount: 170,
    rockCount: 70,
    cloudCount: 9,
    maxPixelRatio: 1.5,        // batas resolusi demi performa HP kelas menengah
    player: {
      radius: 0.45,
      walkSpeed: 3.4,
      runSpeed: 7.6,
      runThreshold: 0.8,       // dorongan joystick minimal untuk berlari
      jumpSpeed: 8,
      gravity: 24,
      staminaMax: 100,
      staminaDrain: 20,        // per detik saat berlari
      staminaRegen: 14,        // per detik saat tidak berlari
      staminaResume: 25        // stamina minimal agar bisa berlari lagi setelah habis
    },
    camera: {
      fov: 62,
      dist: 8.5,
      height: 1.6,
      minPitch: 0.12,
      maxPitch: 1.25,
      sens: 0.0055
    }
  };

  /* ========================================================
     UTIL
     ======================================================== */
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const smooth = (dt, k) => 1 - Math.exp(-k * dt);   // faktor lerp tidak tergantung FPS
  function lerpAngle(a, b, t) {
    const d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
    return a + d * t;
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  const rng = mulberry32(Config.seed);

  // Noise nilai sederhana untuk bentuk terrain
  function hash2(ix, iz) {
    let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }
  function valueNoise(x, z) {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = x - ix, fz = z - iz;
    const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
    const a = hash2(ix, iz), b = hash2(ix + 1, iz);
    const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
    return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sz;
  }
  function fbm(x, z) {
    let v = 0, amp = 0.5, f = 1;
    for (let i = 0; i < 4; i++) { v += valueNoise(x * f, z * f) * amp; f *= 2; amp *= 0.5; }
    return v / 0.9375;   // 0..1
  }

  /* ========================================================
     GAME - inti: scene, kamera, renderer, loop, daftar sistem
     ======================================================== */
  const Game = {
    scene: null,
    camera: null,
    renderer: null,
    time: 0,
    systems: [],
    colliders: [],                       // lingkaran penghalang {x, z, r}
    camState: { yaw: 0, pitch: 0.45 },   // dibaca Player agar gerak searah kamera
    heightAt: function () { return 0; }, // diisi oleh sistem World

    register: function (system) { this.systems.push(system); return this; },

    init: function () {
      const canvas = document.getElementById('game');
      this.renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Config.maxPixelRatio));
      this.renderer.setSize(window.innerWidth, window.innerHeight);

      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0xbfe3f5);
      this.scene.fog = new THREE.Fog(0xbfe3f5, 70, 300);

      this.camera = new THREE.PerspectiveCamera(Config.camera.fov, window.innerWidth / window.innerHeight, 0.1, 900);

      window.addEventListener('resize', () => this.resize());
      window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 250));

      for (const s of this.systems) if (s.init) s.init(this);
    },

    resize: function () {
      const w = window.innerWidth, h = window.innerHeight;
      this.renderer.setSize(w, h);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    },

    start: function () {
      let last = performance.now();
      const loop = (now) => {
        requestAnimationFrame(loop);
        const dt = Math.min((now - last) / 1000, 0.05);   // batasi lonjakan saat lag
        last = now;
        this.time += dt;
        for (const s of this.systems) if (s.update) s.update(dt, this);
        this.renderer.render(this.scene, this.camera);
      };
      requestAnimationFrame(loop);
    }
  };

  /* ========================================================
     SISTEM: INPUT - joystick virtual, geser kamera, tombol, keyboard
     ======================================================== */
  const Input = {
    move: { x: 0, y: 0 },    // x kanan(+), y maju(+), panjang maksimal 1
    moveMag: 0,
    lookDX: 0,
    lookDY: 0,
    jump: false,
    joy: { x: 0, y: 0 },
    kb: { x: 0, y: 0 },
    keys: {},

    init: function () {
      const $ = (id) => document.getElementById(id);
      const zone = $('joyZone'), base = $('joyBase'), knob = $('joyKnob');
      const canvas = $('game'), btnJump = $('btnJump');
      const self = this;
      const JOY_R = 56;

      /* --- Joystick melayang: muncul di titik sentuh --- */
      let joyId = null, cx = 0, cy = 0;

      function setKnob(e) {
        let dx = e.clientX - cx, dy = e.clientY - cy;
        const len = Math.hypot(dx, dy);
        if (len > JOY_R) { dx = dx / len * JOY_R; dy = dy / len * JOY_R; }
        knob.style.transform = 'translate(calc(-50% + ' + dx + 'px), calc(-50% + ' + dy + 'px))';
        self.joy.x = dx / JOY_R;
        self.joy.y = -dy / JOY_R;
      }
      function endJoy(e) {
        if (e.pointerId !== joyId) return;
        joyId = null;
        self.joy.x = 0; self.joy.y = 0;
        knob.style.transform = 'translate(-50%, -50%)';
        base.classList.remove('active');
        base.style.left = ''; base.style.top = ''; base.style.bottom = '';
      }
      zone.addEventListener('pointerdown', function (e) {
        if (joyId !== null) return;
        joyId = e.pointerId;
        zone.setPointerCapture(e.pointerId);
        cx = e.clientX; cy = e.clientY;
        base.style.left = cx + 'px';
        base.style.top = cy + 'px';
        base.style.bottom = 'auto';
        base.classList.add('active');
        setKnob(e);
        e.preventDefault();
      });
      zone.addEventListener('pointermove', function (e) { if (e.pointerId === joyId) setKnob(e); });
      zone.addEventListener('pointerup', endJoy);
      zone.addEventListener('pointercancel', endJoy);

      /* --- Geser di layar (kanan) untuk memutar kamera --- */
      let lookId = null, lx = 0, ly = 0;
      canvas.addEventListener('pointerdown', function (e) {
        if (lookId !== null) return;
        lookId = e.pointerId;
        canvas.setPointerCapture(e.pointerId);
        lx = e.clientX; ly = e.clientY;
      });
      canvas.addEventListener('pointermove', function (e) {
        if (e.pointerId !== lookId) return;
        self.lookDX += e.clientX - lx;
        self.lookDY += e.clientY - ly;
        lx = e.clientX; ly = e.clientY;
      });
      function endLook(e) { if (e.pointerId === lookId) lookId = null; }
      canvas.addEventListener('pointerup', endLook);
      canvas.addEventListener('pointercancel', endLook);

      /* --- Tombol lompat --- */
      btnJump.addEventListener('pointerdown', function (e) {
        self.jump = true;
        btnJump.classList.add('pressed');
        e.preventDefault();
      });
      const releaseJump = function () { btnJump.classList.remove('pressed'); };
      btnJump.addEventListener('pointerup', releaseJump);
      btnJump.addEventListener('pointercancel', releaseJump);
      btnJump.addEventListener('pointerleave', releaseJump);

      /* --- Keyboard (untuk tes di browser komputer) --- */
      window.addEventListener('keydown', function (e) {
        self.keys[e.code] = true;
        if (e.code === 'Space') { self.jump = true; e.preventDefault(); }
      });
      window.addEventListener('keyup', function (e) { self.keys[e.code] = false; });

      document.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    },

    update: function () {
      const k = this.keys;
      this.kb.x = ((k.KeyD || k.ArrowRight) ? 1 : 0) - ((k.KeyA || k.ArrowLeft) ? 1 : 0);
      this.kb.y = ((k.KeyW || k.ArrowUp) ? 1 : 0) - ((k.KeyS || k.ArrowDown) ? 1 : 0);
      // Shift = dorong penuh (lari) saat memakai keyboard
      const kbScale = (k.ShiftLeft || k.ShiftRight) ? 1 : 0.6;

      let x = this.joy.x + this.kb.x * kbScale;
      let y = this.joy.y + this.kb.y * kbScale;
      const len = Math.hypot(x, y);
      if (len > 1) { x /= len; y /= len; }
      this.move.x = x; this.move.y = y;
      this.moveMag = Math.min(len, 1);
    }
  };

  /* ========================================================
     SISTEM: WORLD - langit, cahaya, terrain, air, pohon, batu, awan
     ======================================================== */
  const World = {
    water: null, sky: null, sun: null, clouds: [],

    heightAt: function (x, z) {
      const d = Math.hypot(x, z) / Config.islandRadius;
      const f = Math.max(0, 1 - Math.pow(d, 2.4));        // 1 di tengah, 0 di tepi pulau
      const n = fbm(x * 0.018 + 50, z * 0.018 + 50);
      return f * (3 + n * 9) - 3 * (1 - f);
    },

    init: function (game) {
      game.heightAt = this.heightAt;
      this.buildLighting(game);
      this.buildSky(game);
      this.buildTerrain(game);
      this.buildWater(game);
      this.buildTrees(game);
      this.buildRocks(game);
      this.buildClouds(game);
    },

    buildLighting: function (game) {
      game.scene.add(new THREE.HemisphereLight(0xcfe9ff, 0x4a6b3a, 0.95));
      const sun = new THREE.DirectionalLight(0xfff1d0, 0.85);
      sun.position.set(60, 100, 40);
      game.scene.add(sun);               // tanpa bayangan real-time demi performa
    },

    buildSky: function (game) {
      const R = 500;
      const geo = new THREE.SphereGeometry(R, 16, 10);
      const pos = geo.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      const horizon = new THREE.Color(0xbfe3f5), top = new THREE.Color(0x3a8ee6), c = new THREE.Color();
      for (let i = 0; i < pos.count; i++) {
        const t = Math.max(0, pos.getY(i) / R);
        c.copy(horizon).lerp(top, Math.pow(t, 0.6));
        colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      this.sky = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
      this.sky.renderOrder = -2;
      game.scene.add(this.sky);

      this.sun = new THREE.Mesh(new THREE.SphereGeometry(16, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfff4c2, fog: false }));
      this.sunDir = new THREE.Vector3(0.45, 0.75, 0.3).normalize().multiplyScalar(440);
      game.scene.add(this.sun);
    },

    buildTerrain: function (game) {
      const S = Config.meshSize, seg = Config.meshSegments;
      const geo = new THREE.PlaneGeometry(S, S, seg, seg);
      geo.rotateX(-Math.PI / 2);
      const pos = geo.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      const c = new THREE.Color();
      for (let i = 0; i < pos.count; i++) {
        const h = this.heightAt(pos.getX(i), pos.getZ(i));
        pos.setY(i, h);
        if (h < 0) c.set(0xb9a574);            // dasar laut
        else if (h < 0.9) c.set(0xe3d3a0);     // pasir pantai
        else if (h < 6.5) c.set(0x5fa04e);     // rumput
        else if (h < 9.5) c.set(0x4a7d3f);     // rumput tinggi
        else c.set(0x8b8d90);                  // batu puncak
        c.offsetHSL(0, 0, (rng() - 0.5) * 0.07);
        colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.computeVertexNormals();
      game.scene.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));
    },

    buildWater: function (game) {
      const geo = new THREE.PlaneGeometry(1500, 1500);
      geo.rotateX(-Math.PI / 2);
      this.water = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({
        color: 0x2a9fd6, transparent: true, opacity: 0.82, shininess: 70, specular: 0x99ccee
      }));
      game.scene.add(this.water);
    },

    buildTrees: function (game) {
      const trunkGeo = new THREE.CylinderGeometry(0.15, 0.22, 1.6, 5); trunkGeo.translate(0, 0.8, 0);
      const leafAGeo = new THREE.ConeGeometry(1.2, 2.2, 6); leafAGeo.translate(0, 2.2, 0);
      const leafBGeo = new THREE.ConeGeometry(0.9, 1.8, 6); leafBGeo.translate(0, 3.5, 0);
      const N = Config.treeCount;
      const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshLambertMaterial({ color: 0x6b4a2f, flatShading: true }), N);
      const leafA = new THREE.InstancedMesh(leafAGeo, new THREE.MeshLambertMaterial({ flatShading: true }), N);
      const leafB = new THREE.InstancedMesh(leafBGeo, new THREE.MeshLambertMaterial({ flatShading: true }), N);

      const dummy = new THREE.Object3D(), col = new THREE.Color();
      const placed = [];
      let tries = 0;
      while (placed.length < N && tries < N * 12) {
        tries++;
        const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * Config.islandRadius * 0.95;
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        const h = this.heightAt(x, z);
        if (h < 1.3 || h > 8.5) continue;
        if (Math.hypot(x, z) < 6) continue;                    // area aman tempat pemain muncul
        let ok = true;
        for (const p of placed) { if (Math.hypot(p.x - x, p.z - z) < 2.4) { ok = false; break; } }
        if (!ok) continue;
        placed.push({ x: x, z: z, h: h, s: 0.8 + rng() * 0.9, ry: rng() * Math.PI * 2 });
      }
      placed.forEach((p, i) => {
        dummy.position.set(p.x, p.h - 0.1, p.z);
        dummy.rotation.set(0, p.ry, 0);
        dummy.scale.setScalar(p.s);
        dummy.updateMatrix();
        trunks.setMatrixAt(i, dummy.matrix);
        leafA.setMatrixAt(i, dummy.matrix);
        leafB.setMatrixAt(i, dummy.matrix);
        col.setHSL(0.29 + rng() * 0.06, 0.5, 0.27 + rng() * 0.1);
        leafA.setColorAt(i, col);
        leafB.setColorAt(i, col);
        game.colliders.push({ x: p.x, z: p.z, r: 0.4 * p.s });
      });
      trunks.count = leafA.count = leafB.count = placed.length;
      game.scene.add(trunks, leafA, leafB);
    },

    buildRocks: function (game) {
      const N = Config.rockCount;
      const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ flatShading: true }), N);
      const dummy = new THREE.Object3D(), col = new THREE.Color();
      let n = 0, tries = 0;
      while (n < N && tries < N * 12) {
        tries++;
        const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * Config.islandRadius * 0.95;
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        const h = this.heightAt(x, z);
        if (h < 0.6 || h > 11) continue;
        if (Math.hypot(x, z) < 5) continue;
        const s = 0.6 + rng() * 1.4;
        dummy.position.set(x, h + s * 0.2, z);
        dummy.rotation.set(rng() * 3, rng() * 3, rng() * 3);
        dummy.scale.set(s, s * 0.7, s * 0.9);
        dummy.updateMatrix();
        mesh.setMatrixAt(n, dummy.matrix);
        col.setHSL(0.6, 0.05, 0.42 + rng() * 0.15);
        mesh.setColorAt(n, col);
        game.colliders.push({ x: x, z: z, r: s * 0.85 });
        n++;
      }
      mesh.count = n;
      game.scene.add(mesh);
    },

    buildClouds: function (game) {
      const geo = new THREE.IcosahedronGeometry(1, 1);
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
      for (let i = 0; i < Config.cloudCount; i++) {
        const g = new THREE.Group();
        for (let j = 0; j < 3; j++) {
          const m = new THREE.Mesh(geo, mat);
          m.position.set((j - 1) * 9, rng() * 2, rng() * 4);
          m.scale.set(9 + rng() * 5, 4 + rng() * 2, 6 + rng() * 3);
          g.add(m);
        }
        const a = rng() * Math.PI * 2, r = 130 + rng() * 170;
        g.position.set(Math.cos(a) * r, 75 + rng() * 40, Math.sin(a) * r);
        game.scene.add(g);
        this.clouds.push(g);
      }
    },

    update: function (dt, game) {
      const cam = game.camera.position;
      this.sky.position.copy(cam);
      this.sun.position.copy(cam).add(this.sunDir);
      this.water.position.y = Math.sin(game.time * 0.8) * 0.05;
      for (const c of this.clouds) {
        c.position.x += dt * 1.5;
        if (c.position.x > 320) c.position.x = -320;
      }
    }
  };

  /* ========================================================
     SISTEM: PLAYER - karakter sementara, gerak, lari, lompat, stamina
     (Nanti: elemen, skill, HP, dan combat ditambahkan sebagai
     sistem terpisah yang membaca Player.pos / Player.heading)
     ======================================================== */
  const Player = {
    pos: new THREE.Vector3(0, 0, 0),
    heading: 0,
    vy: 0,
    grounded: true,
    stamina: Config.player.staminaMax,
    exhausted: false,
    running: false,
    state: 'Diam',
    speed: 0,
    phase: 0,
    parts: {},
    model: null,

    init: function (game) {
      this.buildModel();
      game.scene.add(this.model);
      this.pos.set(0, game.heightAt(0, 0), 0);
      this.model.position.copy(this.pos);
    },

    buildModel: function () {
      const mat = (c) => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
      const skin = mat(0xf0c8a0), shirt = mat(0x2f7fd8), pants = mat(0x3b3f55), hair = mat(0x2b1d14), dark = mat(0x111111);
      const box = (w, h, d, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); return b; };

      const g = new THREE.Group();
      const body = new THREE.Group();          // bagian yang naik-turun saat berjalan
      body.add(box(0.7, 0.85, 0.4, shirt, 0, 1.15, 0));
      body.add(box(0.46, 0.46, 0.46, skin, 0, 1.83, 0));
      body.add(box(0.5, 0.16, 0.5, hair, 0, 2.1, -0.02));
      body.add(box(0.07, 0.07, 0.04, dark, -0.1, 1.86, 0.24));
      body.add(box(0.07, 0.07, 0.04, dark, 0.1, 1.86, 0.24));
      g.add(body);

      const limb = (w, h, d, m, px, py) => {
        const pivot = new THREE.Group();
        pivot.position.set(px, py, 0);
        const mesh = box(w, h, d, m, 0, -h / 2, 0);
        pivot.add(mesh);
        g.add(pivot);
        return pivot;
      };
      this.parts.legL = limb(0.28, 0.75, 0.3, pants, -0.18, 0.75);
      this.parts.legR = limb(0.28, 0.75, 0.3, pants, 0.18, 0.75);
      this.parts.armL = limb(0.22, 0.72, 0.24, skin, -0.48, 1.52);
      this.parts.armR = limb(0.22, 0.72, 0.24, skin, 0.48, 1.52);
      this.parts.body = body;
      this.model = g;
    },

    resolveCollisions: function (game) {
      const pr = Config.player.radius;
      for (const c of game.colliders) {
        const dx = this.pos.x - c.x, dz = this.pos.z - c.z;
        const min = pr + c.r;
        const d2 = dx * dx + dz * dz;
        if (d2 < min * min) {
          const d = Math.sqrt(d2) || 0.0001;
          this.pos.x = c.x + dx / d * min;
          this.pos.z = c.z + dz / d * min;
        }
      }
    },

    update: function (dt, game) {
      const P = Config.player;
      const m = Input.moveMag;
      let dirX = 0, dirZ = 0;

      /* --- arah gerak relatif terhadap kamera --- */
      if (m > 0.05) {
        const yaw = game.camState.yaw;
        const fx = -Math.sin(yaw), fz = -Math.cos(yaw);   // depan kamera
        const rx = Math.cos(yaw), rz = -Math.sin(yaw);    // kanan kamera
        dirX = fx * Input.move.y + rx * Input.move.x;
        dirZ = fz * Input.move.y + rz * Input.move.x;
        const len = Math.hypot(dirX, dirZ) || 1;
        dirX /= len; dirZ /= len;
      }

      /* --- jalan atau lari + stamina --- */
      if (this.exhausted && this.stamina >= P.staminaResume) this.exhausted = false;
      this.running = m >= P.runThreshold && !this.exhausted && this.stamina > 0;
      let speed = 0;
      if (m > 0.05) {
        speed = this.running ? P.runSpeed : P.walkSpeed * clamp(m / P.runThreshold, 0.3, 1);
      }
      if (this.running) {
        this.stamina -= P.staminaDrain * dt;
        if (this.stamina <= 0) { this.stamina = 0; this.exhausted = true; }
      } else {
        this.stamina = Math.min(P.staminaMax, this.stamina + P.staminaRegen * dt);
      }
      this.speed = speed;

      /* --- pindah posisi (tidak boleh masuk air, ada slide di tepi) --- */
      if (speed > 0) {
        const px = this.pos.x, pz = this.pos.z;
        const nx = px + dirX * speed * dt, nz = pz + dirZ * speed * dt;
        const ok = (x, z) => game.heightAt(x, z) > Config.walkableMin;
        if (ok(nx, nz)) { this.pos.x = nx; this.pos.z = nz; }
        else if (ok(nx, pz)) { this.pos.x = nx; }
        else if (ok(px, nz)) { this.pos.z = nz; }
        this.resolveCollisions(game);
        if (!ok(this.pos.x, this.pos.z)) { this.pos.x = px; this.pos.z = pz; }

        this.heading = lerpAngle(this.heading, Math.atan2(dirX, dirZ), smooth(dt, 14));
      }

      /* --- lompat dan gravitasi --- */
      const gy = game.heightAt(this.pos.x, this.pos.z);
      if (Input.jump && this.grounded) { this.vy = P.jumpSpeed; this.grounded = false; }
      Input.jump = false;
      if (this.grounded) {
        this.pos.y = gy;
      } else {
        this.vy -= P.gravity * dt;
        this.pos.y += this.vy * dt;
        if (this.pos.y <= gy && this.vy <= 0) { this.pos.y = gy; this.vy = 0; this.grounded = true; }
      }

      /* --- status untuk HUD --- */
      if (!this.grounded) this.state = 'Melompat';
      else if (speed > 0 && this.running) this.state = 'Berlari';
      else if (speed > 0) this.state = 'Berjalan';
      else this.state = 'Diam';

      this.animate(dt, speed);
      this.model.position.copy(this.pos);
      this.model.rotation.y = this.heading;
    },

    animate: function (dt, speed) {
      const p = this.parts;
      const k = smooth(dt, 16);
      let legSwing = 0, armSwing = 0, armTarget = 0, bob = 0;

      if (!this.grounded) {
        armTarget = -2.4;                                   // tangan terangkat saat melompat
        p.legL.rotation.x += (0.5 - p.legL.rotation.x) * k;
        p.legR.rotation.x += (-0.3 - p.legR.rotation.x) * k;
        p.armL.rotation.x += (armTarget - p.armL.rotation.x) * k;
        p.armR.rotation.x += (armTarget - p.armR.rotation.x) * k;
        p.body.position.y += (0 - p.body.position.y) * k;
        return;
      }

      if (speed > 0) {
        this.phase += dt * (this.running ? 13 : 8) * (0.6 + 0.4 * speed / Config.player.runSpeed);
        const amp = this.running ? 0.95 : 0.6;
        legSwing = Math.sin(this.phase) * amp;
        armSwing = -legSwing * 0.9;
        bob = Math.abs(Math.sin(this.phase)) * (this.running ? 0.09 : 0.05);
      }
      p.legL.rotation.x += (legSwing - p.legL.rotation.x) * k;
      p.legR.rotation.x += (-legSwing - p.legR.rotation.x) * k;
      p.armL.rotation.x += (armSwing - p.armL.rotation.x) * k;
      p.armR.rotation.x += (-armSwing - p.armR.rotation.x) * k;
      p.body.position.y += (bob - p.body.position.y) * k;
    }
  };

  /* ========================================================
     SISTEM: CAMERA RIG - kamera third-person yang mengorbit pemain
     ======================================================== */
  const CameraRig = {
    target: new THREE.Vector3(),
    desired: new THREE.Vector3(),
    first: true,

    update: function (dt, game) {
      const C = Config.camera, s = game.camState;
      s.yaw -= Input.lookDX * C.sens;
      s.pitch = clamp(s.pitch + Input.lookDY * C.sens, C.minPitch, C.maxPitch);
      Input.lookDX = 0; Input.lookDY = 0;

      this.target.set(Player.pos.x, Player.pos.y + C.height, Player.pos.z);
      const cp = Math.cos(s.pitch);
      this.desired.set(
        this.target.x + Math.sin(s.yaw) * cp * C.dist,
        this.target.y + Math.sin(s.pitch) * C.dist,
        this.target.z + Math.cos(s.yaw) * cp * C.dist
      );
      // Kamera tidak boleh masuk ke dalam tanah
      const minY = game.heightAt(this.desired.x, this.desired.z) + 0.7;
      if (this.desired.y < minY) this.desired.y = minY;

      if (this.first) { game.camera.position.copy(this.desired); this.first = false; }
      else game.camera.position.lerp(this.desired, smooth(dt, 16));
      game.camera.lookAt(this.target);
    }
  };

  /* ========================================================
     SISTEM: HUD - bar stamina, status, FPS, koordinat
     ======================================================== */
  const HUD = {
    fill: null, status: null, info: null,
    frames: 0, acc: 0, fps: 0,

    init: function () {
      this.fill = document.getElementById('staminaFill');
      this.status = document.getElementById('statusText');
      this.info = document.getElementById('infoText');
    },

    update: function (dt) {
      const pct = Player.stamina / Config.player.staminaMax * 100;
      this.fill.style.width = pct.toFixed(1) + '%';
      this.fill.classList.toggle('empty', Player.exhausted);
      this.status.textContent = Player.state;

      this.frames++; this.acc += dt;
      if (this.acc >= 0.5) {
        this.fps = Math.round(this.frames / this.acc);
        this.frames = 0; this.acc = 0;
        this.info.textContent = this.fps + ' FPS  |  X ' + Math.round(Player.pos.x) + '  Z ' + Math.round(Player.pos.z);
      }
    }
  };

  /* ========================================================
     DAFTAR SISTEM - urutan = urutan update tiap frame
     Tahap berikutnya (jangan ditambah dulu sebelum tahap 1 stabil):
       Game.register(Elemental)  // elemen & fusion
       Game.register(Combat)     // skill, damage, status effect
       Game.register(Progress)   // EXP, level, unlock
     ======================================================== */
  Game.register(Input)
      .register(World)
      .register(Player)
      .register(CameraRig)
      .register(HUD);

  try {
    Game.init();
    Game.start();
    const loading = document.getElementById('loading');
    setTimeout(function () { loading.classList.add('hide'); }, 300);
  } catch (err) {
    console.error(err);
    showError('Terjadi error: ' + (err && err.message ? err.message : err));
  }

})();
