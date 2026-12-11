/* ==========================================================
   JKM: ELEMENTAL WORLD  -  V0.2  (lapisan RPG)
   Dimuat SETELAH game.js. Memakai objek window.JKM dari game.js
   dan menambahkan sistem baru lewat Game.register():

     Stats      HP, MP, ATK, DEF, EXP, level, mati/bangkit
     Quests     3 misi berurutan
     NPCs       4 NPC + dialog
     Monsters   slime, monster api, monster batu (AI + loot)
     Combat     6 elemen, basic attack, skill, ultimate, efek
     FX         efek visual ringan (cincin, ledakan, petir)
     UI         HUD, tombol, dialog, inventory
     Labels     nama NPC, bar HP monster, angka damage

   Dunia, karakter, joystick, dan kamera tetap dari game.js.
   ========================================================== */
'use strict';

(function () {

  const J = window.JKM;
  if (!J) { console.error('game.js belum dimuat'); return; }

  const Game = J.Game, Config = J.Config, Input = J.Input, Player = J.Player;
  const clamp = J.util.clamp, smooth = J.util.smooth, lerpAngle = J.util.lerpAngle;
  const $ = (id) => document.getElementById(id);
  const rand = (a, b) => a + Math.random() * (b - a);
  const MAX_LEVEL = 30;

  /* Geometri bersama untuk efek (hemat memori) */
  const geo = {
    ring: new THREE.RingGeometry(0.8, 1, 32).rotateX(-Math.PI / 2),
    sphere: new THREE.IcosahedronGeometry(1, 0),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 5, 1, false),
    cylOpen: new THREE.CylinderGeometry(1, 1, 1, 8, 1, true)
  };
  const UP = new THREE.Vector3(0, 1, 0);

  /* ========================================================
     DATA: ELEMEN
     type: proj (peluru), aoe (area), heal, buff, dash, chain
     mul = pengali damage terhadap ATK pemain
     ======================================================== */
  const ORDER = ['fire', 'water', 'earth', 'wind', 'lightning', 'ice'];

  const ELEMENTS = {
    fire: {
      id: 'fire', name: 'Api', color: 0xff5a2a, css: '#ff5a2a',
      basic: { name: 'Percik', type: 'proj', mul: 1.0, speed: 22, size: 0.3, range: 16, cd: 0.45, mana: 0 },
      s1: { name: 'Ledakan', type: 'aoe', at: 'target', radius: 4, mul: 2.0, delay: 0.35, cd: 4, mana: 12, burn: { t: 3, dps: 0.25 } },
      s2: { name: 'Meteor', type: 'proj', mul: 2.6, speed: 15, size: 0.6, range: 18, cd: 6, mana: 18, explode: 2.8, burn: { t: 2, dps: 0.2 } },
      ult: { name: 'Inferno', type: 'aoe', at: 'self', radius: 9, mul: 5, delay: 0.25, cd: 25, mana: 40, burn: { t: 4, dps: 0.3 } }
    },
    water: {
      id: 'water', name: 'Air', color: 0x3ba7ff, css: '#3ba7ff',
      basic: { name: 'Tembak', type: 'proj', mul: 0.9, speed: 22, size: 0.3, range: 16, cd: 0.4, mana: 0 },
      s1: { name: 'Gelombang', type: 'proj', mul: 1.8, speed: 14, size: 0.9, range: 16, cd: 4, mana: 12, pierce: true, slow: { t: 3, f: 0.5 } },
      s2: { name: 'Penyembuh', type: 'heal', pct: 0.35, cd: 10, mana: 20 },
      ult: { name: 'Tsunami', type: 'aoe', at: 'self', radius: 10, mul: 4.5, delay: 0.3, cd: 25, mana: 40, knock: 6, slow: { t: 4, f: 0.5 } }
    },
    earth: {
      id: 'earth', name: 'Tanah', color: 0xb08a4a, css: '#b08a4a',
      basic: { name: 'Batu', type: 'proj', mul: 1.1, speed: 18, size: 0.35, range: 14, cd: 0.55, mana: 0 },
      s1: { name: 'Gempa', type: 'aoe', at: 'self', radius: 5, mul: 2.0, delay: 0.2, cd: 6, mana: 12, stun: 1.5 },
      s2: { name: 'Perisai', type: 'buff', defMul: 1.8, t: 8, cd: 14, mana: 16 },
      ult: { name: 'Meteor Batu', type: 'aoe', at: 'target', radius: 6, mul: 5.5, delay: 0.9, cd: 28, mana: 40, stun: 2, drop: true }
    },
    wind: {
      id: 'wind', name: 'Angin', color: 0x8fe3b8, css: '#8fe3b8',
      basic: { name: 'Tebasan', type: 'proj', mul: 0.9, speed: 28, size: 0.3, range: 15, cd: 0.35, mana: 0 },
      s1: { name: 'Tebas Dash', type: 'dash', dist: 7, mul: 1.8, cd: 4, mana: 10 },
      s2: { name: 'Pusaran', type: 'aoe', at: 'target', radius: 4, mul: 1.6, delay: 0.25, cd: 6, mana: 14, knock: -4 },
      ult: { name: 'Badai', type: 'aoe', at: 'self', radius: 9, mul: 1.3, ticks: 4, interval: 0.35, delay: 0.2, cd: 25, mana: 40, knock: 2 }
    },
    lightning: {
      id: 'lightning', name: 'Petir', color: 0xffe14a, css: '#ffe14a',
      basic: { name: 'Kilat', type: 'proj', mul: 1.0, speed: 36, size: 0.25, range: 18, cd: 0.4, mana: 0 },
      s1: { name: 'Rantai', type: 'chain', jumps: 3, range: 14, mul: 1.8, stun: 0.4, cd: 4, mana: 12 },
      s2: { name: 'Sambaran', type: 'aoe', at: 'target', radius: 3, mul: 3.0, delay: 0.45, cd: 6, mana: 16, stun: 1, bolt: true },
      ult: { name: 'Badai Petir', type: 'aoe', at: 'self', radius: 11, mul: 1.6, ticks: 5, interval: 0.3, delay: 0.25, cd: 26, mana: 40, bolt: true }
    },
    ice: {
      id: 'ice', name: 'Es', color: 0x8fe0ff, css: '#8fe0ff',
      basic: { name: 'Pecahan', type: 'proj', mul: 1.0, speed: 24, size: 0.3, range: 16, cd: 0.45, mana: 0, slow: { t: 1.5, f: 0.7 } },
      s1: { name: 'Panah Es', type: 'proj', mul: 2.0, speed: 26, size: 0.4, range: 18, cd: 4, mana: 10, slow: { t: 3, f: 0.5 } },
      s2: { name: 'Nova Beku', type: 'aoe', at: 'self', radius: 5, mul: 1.6, delay: 0.2, cd: 8, mana: 16, stun: 2 },
      ult: { name: 'Zero Mutlak', type: 'aoe', at: 'self', radius: 10, mul: 4.5, delay: 0.3, cd: 26, mana: 40, stun: 3 }
    }
  };

  /* ========================================================
     DATA: ITEM
     ======================================================== */
  const ITEM_DEFS = {
    gold: { name: 'Gold', desc: 'Mata uang pulau.', color: '#f2b53c' },
    core: { name: 'Monster Core', desc: 'Inti energi monster. Laku dijual (5 Gold).', color: '#9be37a', sell: 5 },
    fire: { name: 'Fire Crystal', desc: 'Kristal panas dari monster api. Dijual 20 Gold.', color: '#ff7a3a', sell: 20 },
    stone: { name: 'Earth Stone', desc: 'Batu bertenaga dari golem. Dijual 15 Gold.', color: '#c9a468', sell: 15 },
    potion: { name: 'Ramuan HP', desc: 'Memulihkan 60 HP.', color: '#ff6b8a', usable: true }
  };
  const ITEM_ORDER = ['gold', 'core', 'fire', 'stone', 'potion'];
  const POTION_PRICE = 25;

  /* ========================================================
     INVENTORY
     ======================================================== */
  const Inventory = {
    items: { gold: 0, core: 0, fire: 0, stone: 0, potion: 0 },

    add: function (id, n) {
      this.items[id] = (this.items[id] || 0) + n;
      if (UI.ready && UI.modal === 'inventory') UI.renderInventory();
    },
    count: function (id) { return this.items[id] || 0; },
    use: function (id) {
      if (id !== 'potion' || this.items.potion <= 0) return;
      if (Stats.dead) return;
      if (Stats.hp >= Stats.maxHp) { UI.toast('HP sudah penuh', 'warn'); return; }
      this.items.potion--;
      Stats.heal(60);
      UI.toast('Ramuan HP dipakai', 'good');
      UI.renderInventory();
    }
  };

  /* ========================================================
     STATS: HP, MP, EXP, level
     ======================================================== */
  const Stats = {
    level: 1, exp: 0, expNext: 50,
    hp: 100, maxHp: 100, mp: 60, maxMp: 60,
    atk: 12, def: 5, crit: 0.08,
    dead: false, iframe: 0, lastHurt: -99,

    init: function () {
      this.recalc();
      this.hp = this.maxHp;
      this.mp = this.maxMp;
    },

    recalc: function () {
      const l = this.level - 1;
      this.maxHp = 100 + l * 18;
      this.maxMp = 60 + l * 8;
      this.atk = 12 + l * 3;
      this.def = 5 + l * 1.5;
      this.crit = Math.min(0.3, 0.08 + l * 0.005);
      this.expNext = 50 + l * 40;
    },

    effDef: function () { return this.def * (Combat.buff ? Combat.buff.defMul : 1); },

    addExp: function (n) {
      if (this.level >= MAX_LEVEL) return;
      this.exp += n;
      let up = false;
      while (this.exp >= this.expNext && this.level < MAX_LEVEL) {
        this.exp -= this.expNext;
        this.level++;
        this.recalc();
        up = true;
      }
      if (this.level >= MAX_LEVEL) this.exp = 0;
      if (up) {
        this.hp = this.maxHp;
        this.mp = this.maxMp;
        UI.banner('LEVEL UP!  Lv ' + this.level);
        UI.toast('HP, MP, ATK, DEF naik. HP dan MP pulih penuh.', 'good');
        FX.ring(Player.pos, 4.5, 0xffe14a, 0.9, 'expand');
        FX.burst(Player.pos, 0xffe14a, 16, 6, 0.9);
      }
    },

    heal: function (n) {
      const before = this.hp;
      this.hp = Math.min(this.maxHp, this.hp + n);
      const real = Math.round(this.hp - before);
      if (real > 0) Labels.floater(Player.pos, 2.3, '+' + real, 'heal');
    },

    hurt: function (raw) {
      if (this.dead || this.iframe > 0) return;
      const amt = Math.max(1, Math.round(raw * 20 / (20 + this.effDef())));
      this.hp -= amt;
      this.iframe = 0.35;
      this.lastHurt = Game.time;
      UI.flash();
      Labels.floater(Player.pos, 2.3, '-' + amt, 'hurt');
      if (this.hp <= 0) { this.hp = 0; this.die(); }
    },

    die: function () {
      this.dead = true;
      Combat.dash = null;
      Input.attackHeld = false;
      UI.showDeath(true);
    },

    respawn: function () {
      this.dead = false;
      this.hp = this.maxHp;
      this.mp = this.maxMp;
      this.iframe = 1;
      Player.pos.set(0, Game.heightAt(0, 0), 0);
      Player.vy = 0;
      Player.grounded = true;
      UI.showDeath(false);
      FX.ring(Player.pos, 3, 0x9be37a, 0.8, 'expand');
    },

    update: function (dt) {
      this.iframe = Math.max(0, this.iframe - dt);
      if (this.dead) return;
      this.mp = Math.min(this.maxMp, this.mp + (3.5 + this.level * 0.25) * dt);
      if (Game.time - this.lastHurt > 6) {
        this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.008 * dt);
      }
    }
  };

  /* ========================================================
     FX: efek visual ringan (tanpa partikel berat)
     ======================================================== */
  const FX = {
    list: [],

    mat: function (color, opacity) {
      return new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: opacity, depthWrite: false, side: THREE.DoubleSide });
    },

    add: function (obj, life, fn) {
      Game.scene.add(obj);
      this.list.push({ o: obj, life: life, t: 0, fn: fn });
    },

    update: function (dt) {
      for (let i = this.list.length - 1; i >= 0; i--) {
        const f = this.list[i];
        f.t += dt;
        const k = Math.min(1, f.t / f.life);
        f.fn(f.o, k, dt);
        if (f.t >= f.life) {
          Game.scene.remove(f.o);
          f.o.traverse(function (n) { if (n.material) n.material.dispose(); });
          this.list.splice(i, 1);
        }
      }
    },

    ring: function (pos, radius, color, life, mode) {
      const m = new THREE.Mesh(geo.ring, this.mat(color, 0.8));
      m.position.set(pos.x, Game.heightAt(pos.x, pos.z) + 0.2, pos.z);
      this.add(m, life, function (o, k) {
        if (mode === 'telegraph') {
          o.scale.setScalar(radius);
          o.material.opacity = 0.4 + 0.25 * Math.sin(k * 40);
        } else {
          o.scale.setScalar(radius * (0.15 + 0.85 * k));
          o.material.opacity = 0.85 * (1 - k);
        }
      });
    },

    burst: function (pos, color, n, speed, life) {
      const g = new THREE.Group();
      const mat = this.mat(color, 1);
      g.position.set(pos.x, pos.y + 0.9, pos.z);
      for (let i = 0; i < n; i++) {
        const p = new THREE.Mesh(geo.sphere, mat);
        p.scale.setScalar(0.14);
        p.userData.v = new THREE.Vector3(rand(-1, 1), rand(0.2, 1.4), rand(-1, 1)).normalize().multiplyScalar(speed * rand(0.5, 1));
        g.add(p);
      }
      this.add(g, life, function (o, k, dt) {
        for (const c of o.children) {
          c.position.addScaledVector(c.userData.v, dt);
          c.userData.v.y -= 10 * dt;
          c.scale.setScalar(0.14 * (1 - k));
        }
        mat.opacity = 1 - k;
      });
    },

    pillar: function (pos, color, life, height, radius) {
      const gy = Game.heightAt(pos.x, pos.z);
      const m = new THREE.Mesh(geo.cylOpen, this.mat(color, 0.9));
      m.position.set(pos.x, gy + height / 2, pos.z);
      m.scale.set(radius, height, radius);
      this.add(m, life, function (o, k) {
        o.material.opacity = 0.9 * (1 - k);
        o.scale.x = o.scale.z = radius * (1 - 0.6 * k);
      });
    },

    bolt: function (a, b, color, life) {
      const g = new THREE.Group();
      const mat = this.mat(color, 1);
      let prev = a.clone();
      const SEG = 4;
      for (let i = 1; i <= SEG; i++) {
        const next = i === SEG ? b.clone() : new THREE.Vector3().lerpVectors(a, b, i / SEG).add(new THREE.Vector3(rand(-0.5, 0.5), rand(-0.4, 0.4), rand(-0.5, 0.5)));
        const dir = new THREE.Vector3().subVectors(next, prev);
        const len = dir.length();
        if (len > 0.001) {
          const m = new THREE.Mesh(geo.cyl, mat);
          m.position.copy(prev).addScaledVector(dir, 0.5);
          m.quaternion.setFromUnitVectors(UP, dir.normalize());
          m.scale.set(0.09, len, 0.09);
          g.add(m);
        }
        prev = next;
      }
      this.add(g, life, function (o, k) { mat.opacity = 1 - k; });
    },

    drop: function (pos, delay, color) {
      const gy = Game.heightAt(pos.x, pos.z);
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: color, flatShading: true }));
      m.scale.setScalar(2.2);
      this.add(m, Math.max(0.1, delay), function (o, k) {
        o.position.set(pos.x, gy + 1.2 + 18 * (1 - k) * (1 - k), pos.z);
        o.rotation.x += 0.1;
      });
    }
  };

  /* ========================================================
     LABELS: nama NPC, bar HP monster, angka damage melayang
     ======================================================== */
  const Labels = {
    layer: null, v: new THREE.Vector3(), floaters: [],

    init: function () { this.layer = $('labels'); },

    make: function (cls, html) {
      const d = document.createElement('div');
      d.className = 'wl ' + cls;
      d.innerHTML = html;
      this.layer.appendChild(d);
      return d;
    },

    place: function (el, x, y, z) {
      this.v.set(x, y, z).project(Game.camera);
      if (this.v.z > 1 || this.v.z < -1) { el.style.display = 'none'; return false; }
      const sx = (this.v.x * 0.5 + 0.5) * window.innerWidth;
      const sy = (-this.v.y * 0.5 + 0.5) * window.innerHeight;
      el.style.display = 'block';
      el.style.transform = 'translate(' + sx.toFixed(1) + 'px,' + sy.toFixed(1) + 'px) translate(-50%,-100%)';
      return true;
    },

    floater: function (pos, yOff, text, cls) {
      const el = this.make('fl ' + cls, text);
      this.floaters.push({ el: el, x: pos.x + rand(-0.3, 0.3), y: pos.y + yOff, z: pos.z + rand(-0.3, 0.3), t: 0 });
      if (this.floaters.length > 30) { const old = this.floaters.shift(); old.el.remove(); }
    },

    refresh: function (dt) {
      // NPC
      for (const n of NPCs.list) {
        const d = Math.hypot(n.pos.x - Player.pos.x, n.pos.z - Player.pos.z);
        if (d > 24) { n.label.style.display = 'none'; continue; }
        const mk = n.marker ? n.marker() : '';
        if (n._mk !== mk) { n.qm.textContent = mk; n._mk = mk; }
        this.place(n.label, n.pos.x, n.pos.y + 2.9, n.pos.z);
      }
      // Monster
      for (const m of Monsters.list) {
        const d = Math.hypot(m.pos.x - Player.pos.x, m.pos.z - Player.pos.z);
        if (m.dead || d > 22) { m.label.style.display = 'none'; continue; }
        const pct = Math.max(0, m.hp / m.maxHp * 100).toFixed(0) + '%';
        if (m._pct !== pct) { m.bar.style.width = pct; m._pct = pct; }
        this.place(m.label, m.pos.x, m.pos.y + m.def.labelY, m.pos.z);
      }
      // Angka damage
      for (let i = this.floaters.length - 1; i >= 0; i--) {
        const f = this.floaters[i];
        f.t += dt;
        f.y += dt * 1.4;
        if (f.t > 0.95) { f.el.remove(); this.floaters.splice(i, 1); continue; }
        if (this.place(f.el, f.x, f.y, f.z)) f.el.style.opacity = String(1 - f.t * f.t);
      }
    }
  };

  /* ========================================================
     QUEST
     ======================================================== */
  const QUEST_DEFS = [
    {
      id: 'talk', name: 'Salam dari Penduduk', kind: 'talk', target: 'mira', need: 1,
      desc: 'Temui Mira, penduduk desa, dan sampaikan salam dari Tetua Arga.',
      exp: 30, items: { gold: 10 },
      offer: 'Selamat datang, anak muda. Pulau ini sedang tidak tenang, tapi sebelum bertarung, kenalilah penduduknya.\nMaukah kau menyampaikan salamku kepada Mira?',
      accept: 'Terima kasih. Mira tinggal di sekitar desa ini. Cari namanya di atas kepalanya.',
      remind: 'Mira masih menunggu salamku. Cari penduduk bernama Mira di sekitar desa.',
      ready: 'Mira sudah menceritakannya padaku. Kau anak yang sopan. Terimalah hadiah kecil ini.'
    },
    {
      id: 'slime', name: 'Basmi Slime', kind: 'kill', target: 'slime', need: 3,
      desc: 'Kalahkan 3 Slime yang merusak ladang desa.',
      exp: 60, items: { gold: 25, potion: 1 },
      offer: 'Sekarang kau sudah kenal desa kami. Ada masalah lain: slime merusak ladang di luar desa.\nTolong kalahkan 3 slime. Slime lemah terhadap Api.',
      accept: 'Bagus! Slime berkeliaran di sekitar desa. Gunakan elemen Api, mereka tidak tahan panas.',
      remind: 'Slime-slime itu masih berkeliaran. Kalahkan 3 ekor, lalu kembali padaku.',
      ready: 'Ladang kami aman lagi berkat dirimu. Ini upahmu, dan sebotol ramuan untuk perjalanan.'
    },
    {
      id: 'fire', name: 'Api di Perbukitan', kind: 'kill', target: 'imp', need: 1,
      desc: 'Kalahkan Ember Imp, monster api yang berkeliaran jauh dari desa.',
      exp: 120, items: { gold: 50, fire: 1 },
      offer: 'Ada yang lebih berbahaya: Ember Imp, monster api, menyebarkan panas dari perbukitan jauh dari desa.\nIa menembakkan bola api. Elemen Es atau Air akan sangat membantu.',
      accept: 'Hati-hati. Jaga jarak dan jangan sampai HP-mu habis. Ramuan bisa dibeli di Pak Dago.',
      remind: 'Ember Imp masih membakar perbukitan. Kalahkan satu ekor lalu kembali.',
      ready: 'Kau mengalahkan monster api itu! Pulau ini aman berkatmu. Terimalah hadiah terbesarku.'
    }
  ];

  const Quests = {
    list: [],

    init: function () {
      this.list = QUEST_DEFS.map(function (d, i) { return { def: d, state: i === 0 ? 'available' : 'locked', progress: 0 }; });
    },

    current: function () { return this.list.find(function (q) { return q.state !== 'done'; }) || null; },
    get: function (id) { return this.list.find(function (q) { return q.def.id === id; }); },

    start: function (id) {
      const q = this.get(id);
      if (!q || q.state !== 'available') return;
      q.state = 'active';
      q.progress = 0;
      UI.toast('Misi diterima: ' + q.def.name, 'quest');
    },

    progressQuest: function (q, n) {
      q.progress = Math.min(q.def.need, q.progress + n);
      if (q.progress >= q.def.need) {
        q.state = 'ready';
        UI.toast('Misi selesai! Kembali ke Tetua Arga', 'quest');
      } else {
        UI.toast(q.def.name + ': ' + q.progress + '/' + q.def.need, 'quest');
      }
    },

    onKill: function (typeId) {
      for (const q of this.list) {
        if (q.state === 'active' && q.def.kind === 'kill' && q.def.target === typeId) this.progressQuest(q, 1);
      }
    },

    onTalk: function (npcId) {
      for (const q of this.list) {
        if (q.state === 'active' && q.def.kind === 'talk' && q.def.target === npcId) this.progressQuest(q, 1);
      }
    },

    complete: function (id) {
      const q = this.get(id);
      if (!q || q.state !== 'ready') return '';
      q.state = 'done';
      const parts = ['+' + q.def.exp + ' EXP'];
      for (const k in q.def.items) {
        Inventory.add(k, q.def.items[k]);
        parts.push('+' + q.def.items[k] + ' ' + ITEM_DEFS[k].name);
      }
      Stats.addExp(q.def.exp);
      const i = this.list.indexOf(q);
      if (this.list[i + 1]) this.list[i + 1].state = 'available';
      UI.toast('Misi tuntas: ' + q.def.name, 'quest');
      return 'Hadiah: ' + parts.join(', ');
    },

    // Teks untuk quest tracker
    tracker: function () {
      const q = this.current();
      if (!q) return { name: 'Semua misi selesai', desc: 'Jelajahi pulau dan berburu monster untuk EXP.', prog: '' };
      if (q.state === 'available') return { name: q.def.name, desc: 'Misi baru tersedia. Bicara dengan Tetua Arga.', prog: '' };
      if (q.state === 'ready') return { name: q.def.name, desc: 'Misi selesai. Kembali ke Tetua Arga untuk hadiah.', prog: q.progress + '/' + q.def.need };
      let prog = q.progress + '/' + q.def.need;
      if (q.def.kind === 'kill') {
        let best = -1;
        for (const m of Monsters.list) {
          if (m.dead || m.def.id !== q.def.target) continue;
          const d = Math.hypot(m.pos.x - Player.pos.x, m.pos.z - Player.pos.z);
          if (best < 0 || d < best) best = d;
        }
        if (best >= 0) prog += '  (terdekat ' + Math.round(best) + ' m)';
      } else if (q.def.kind === 'talk') {
        const n = NPCs.byId(q.def.target);
        if (n) prog += '  (' + n.name + ' ' + Math.round(Math.hypot(n.pos.x - Player.pos.x, n.pos.z - Player.pos.z)) + ' m)';
      }
      return { name: q.def.name, desc: q.def.desc, prog: prog };
    }
  };

  /* ========================================================
     Penempatan: cari titik datar yang bebas dari pohon/batu
     ======================================================== */
  function findFreeSpot(x, z, clear) {
    for (let r = 0; r <= 24; r += 2) {
      const steps = r === 0 ? 1 : 10;
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        const h = Game.heightAt(px, pz);
        if (h < 1.3 || h > 10) continue;
        let ok = true;
        for (const c of Game.colliders) {
          if (Math.hypot(c.x - px, c.z - pz) < c.r + clear) { ok = false; break; }
        }
        if (ok) return { x: px, z: pz };
      }
    }
    return { x: x, z: z };
  }

  /* ========================================================
     MODEL HUMANOID untuk NPC (low poly)
     ======================================================== */
  function humanoid(o) {
    const lam = (c) => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
    const bx = (w, h, d, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); return b; };
    const skin = lam(o.skin || 0xf0c8a0), shirt = lam(o.shirt), pants = lam(o.pants || 0x4a4036), hair = lam(o.hair || 0x3a2a1a), dark = lam(0x111111);
    const g = new THREE.Group();
    const body = new THREE.Group();
    g.add(body);
    body.add(bx(0.76, 0.9, 0.42, shirt, 0, 1.15, 0));
    body.add(bx(0.48, 0.48, 0.48, skin, 0, 1.86, 0));
    body.add(bx(0.07, 0.07, 0.04, dark, -0.1, 1.9, 0.25));
    body.add(bx(0.07, 0.07, 0.04, dark, 0.1, 1.9, 0.25));
    if (o.hat !== 'helmet' && o.hat !== 'straw' && o.hat !== 'wizard') body.add(bx(0.52, 0.16, 0.52, hair, 0, 2.14, -0.02));
    if (o.beard) body.add(bx(0.4, 0.34, 0.12, lam(0xeeeeee), 0, 1.58, 0.22));
    if (o.hat === 'helmet') {
      body.add(bx(0.56, 0.24, 0.56, lam(0x8e949c), 0, 2.15, 0));
      body.add(bx(0.1, 0.3, 0.4, lam(0xc83a3a), 0, 2.38, -0.05));
    }
    if (o.hat === 'straw') {
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.06, 8), lam(0xd9b45a)); brim.position.set(0, 2.12, 0); body.add(brim);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.26, 8), lam(0xd9b45a)); top.position.set(0, 2.27, 0); body.add(top);
    }
    if (o.hat === 'wizard') {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.8, 6), lam(0x6a4aa8)); cone.position.set(0, 2.5, 0); body.add(cone);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.05, 8), lam(0x6a4aa8)); brim.position.set(0, 2.12, 0); body.add(brim);
    }
    if (o.skirt) g.add(bx(0.95, 0.55, 0.6, shirt, 0, 0.62, 0));
    else {
      g.add(bx(0.28, 0.75, 0.3, pants, -0.18, 0.38, 0));
      g.add(bx(0.28, 0.75, 0.3, pants, 0.18, 0.38, 0));
    }
    const armL = new THREE.Group(); armL.position.set(-0.5, 1.52, 0); armL.add(bx(0.22, 0.72, 0.24, skin, 0, -0.36, 0)); g.add(armL);
    const armR = new THREE.Group(); armR.position.set(0.5, 1.52, 0); armR.add(bx(0.22, 0.72, 0.24, skin, 0, -0.36, 0)); g.add(armR);
    if (o.staff) {
      const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 5), lam(0x6b4a2f)); staff.position.set(0, -0.6, 0.15); armR.add(staff);
      const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.14, 0), new THREE.MeshBasicMaterial({ color: 0x7be7ff })); orb.position.set(0, 0.65, 0.15); armR.add(orb);
      armR.rotation.x = -0.3;
    }
    if (o.spear) {
      const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.8, 5), lam(0x6b4a2f)); sp.position.set(0.05, -0.2, 0.1); armR.add(sp);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.4, 5), lam(0xcfd6dc)); tip.position.set(0.05, 1.35, 0.1); armR.add(tip);
    }
    if (o.backpack) body.add(bx(0.55, 0.7, 0.35, lam(0x7a4a22), 0, 1.2, -0.38));
    if (o.cape) body.add(bx(0.7, 1.0, 0.08, lam(o.cape), 0, 1.1, -0.26));
    return { group: g, armL: armL, armR: armR, body: body };
  }

  /* ========================================================
     DIALOG NPC (data-driven: node = {text, choices:[{label, run}]})
     ======================================================== */
  const MIRA_TALK = [
    'Hai! Aku Mira. Tekan tombol elemen di bagian bawah layar untuk berganti kekuatan. Setiap monster punya kelemahan elemen, lihat tulisan "Lemah" di atas kepalanya.',
    'Slime benci panas, tapi bagus kalau kau juga membawa Ramuan HP. Pak Dago menjualnya.',
    'Di hutan jauh dari sini ada golem batu. Katanya Air atau Angin bisa mengikis tubuhnya.',
    'Kalau mana habis, jangan panik. Mana pulih sendiri, dan serangan biasa tidak memakai mana.'
  ];
  let miraIdx = 0;
  let guardLastHeal = -999;

  function closeNode(text) { return { text: text, choices: [{ label: 'Tutup' }] }; }

  const NPC_DEFS = [
    {
      id: 'elder', name: 'Tetua Arga', role: 'Pemberi Quest', x: 9, z: 6,
      look: { shirt: 0x6a4aa8, pants: 0x4a3a6a, hair: 0xeeeeee, beard: true, hat: 'wizard', staff: true },
      marker: function () {
        const q = Quests.current();
        if (!q) return '';
        return q.state === 'available' ? '!' : (q.state === 'ready' ? '?' : '');
      },
      dialog: function () {
        const q = Quests.current();
        if (!q) return closeNode('Kau sudah membantu desa ini lebih dari yang kuharapkan, Pahlawan Elemen. Terus berlatih dan jelajahi pulau ini!');
        if (q.state === 'available') {
          return {
            text: q.def.offer,
            choices: [
              { label: 'Terima Misi', run: function () { Quests.start(q.def.id); return closeNode(q.def.accept); } },
              { label: 'Nanti saja' }
            ]
          };
        }
        if (q.state === 'active') return closeNode(q.def.remind);
        return {
          text: q.def.ready,
          choices: [{
            label: 'Terima Hadiah',
            run: function () {
              const res = Quests.complete(q.def.id);
              const next = Quests.current();
              return closeNode(res + (next ? '\n\nAku punya misi lain untukmu. Bicara lagi denganku.' : '\n\nSemua misiku sudah selesai. Terima kasih, Pahlawan.'));
            }
          }]
        };
      }
    },
    {
      id: 'mira', name: 'Mira', role: 'Penduduk', x: 5, z: -9,
      look: { shirt: 0x4aa86a, hair: 0x7a3a1a, skirt: true },
      marker: function () {
        const q = Quests.get('talk');
        return q && q.state === 'active' ? '!' : '';
      },
      dialog: function () {
        const q = Quests.get('talk');
        if (q && q.state === 'active') {
          Quests.onTalk('mira');
          return closeNode('Oh, Tetua Arga mengirim salam? Sampaikan salamku kembali padanya! Dia orang baik, tapi suka sekali memberi tugas.');
        }
        const t = MIRA_TALK[miraIdx % MIRA_TALK.length];
        miraIdx++;
        return closeNode(t);
      }
    },
    {
      id: 'bram', name: 'Kapten Bram', role: 'Penjaga', x: -9, z: 7,
      look: { shirt: 0x6b7480, pants: 0x3a3f48, hat: 'helmet', spear: true, cape: 0xc83a3a },
      marker: function () { return ''; },
      dialog: function () {
        const self = this;
        return {
          text: 'Aku Kapten Bram, penjaga desa. Slime ada di sekitar desa, monster api di perbukitan jauh, dan golem batu di sisi lain pulau. Jangan lupa mengatur elemenmu sebelum bertarung.',
          choices: [
            {
              label: 'Minta Pemulihan',
              run: function () {
                if (Game.time - guardLastHeal < 20) return closeNode('Kau baru saja kupulihkan. Tunggu sebentar lagi.');
                guardLastHeal = Game.time;
                Stats.hp = Stats.maxHp; Stats.mp = Stats.maxMp;
                FX.ring(Player.pos, 3, 0x6ee07a, 0.8, 'expand');
                return closeNode('Berdirilah tegak. HP dan MP-mu sudah pulih penuh.');
              }
            },
            { label: 'Tutup' }
          ]
        };
      }
    },
    {
      id: 'dago', name: 'Pak Dago', role: 'Pedagang', x: -8, z: -9,
      look: { shirt: 0xd9822a, pants: 0x4a3a2a, hat: 'straw', backpack: true },
      marker: function () { return ''; },
      dialog: function () { return merchantMenu('Selamat datang! Aku membeli hasil buruan dan menjual ramuan. Apa yang kau butuhkan?'); }
    }
  ];

  function merchantMenu(text) {
    let total = 0;
    for (const id in ITEM_DEFS) if (ITEM_DEFS[id].sell) total += ITEM_DEFS[id].sell * Inventory.count(id);
    return {
      text: text + '\n\nGold-mu: ' + Inventory.count('gold') + '  |  Ramuan: ' + Inventory.count('potion'),
      choices: [
        {
          label: 'Jual semua loot (+' + total + ' Gold)',
          run: function () {
            if (total <= 0) return merchantMenu('Kau belum membawa loot yang bisa kujual. Kalahkan monster dulu!');
            for (const id in ITEM_DEFS) {
              if (ITEM_DEFS[id].sell) { Inventory.items[id] = 0; }
            }
            Inventory.add('gold', total);
            UI.toast('+' + total + ' Gold', 'good');
            return merchantMenu('Transaksi bagus! Aku membayar ' + total + ' Gold.');
          }
        },
        {
          label: 'Beli Ramuan HP (' + POTION_PRICE + ' Gold)',
          run: function () {
            if (Inventory.count('gold') < POTION_PRICE) return merchantMenu('Gold-mu belum cukup untuk membeli ramuan.');
            Inventory.items.gold -= POTION_PRICE;
            Inventory.add('potion', 1);
            UI.toast('Membeli Ramuan HP', 'good');
            return merchantMenu('Satu ramuan untukmu. Pakai lewat menu TAS.');
          }
        },
        { label: 'Tutup' }
      ]
    };
  }

  /* ========================================================
     SISTEM NPC
     ======================================================== */
  const NPCs = {
    list: [], near: null,

    byId: function (id) { return this.list.find(function (n) { return n.id === id; }); },

    init: function () {
      for (const d of NPC_DEFS) {
        const spot = findFreeSpot(d.x, d.z, 1.8);
        const h = humanoid(d.look);
        const npc = {
          id: d.id, name: d.name, role: d.role, def: d, model: h,
          pos: new THREE.Vector3(spot.x, Game.heightAt(spot.x, spot.z), spot.z),
          heading: Math.PI, phase: Math.random() * 6, marker: d.marker, dialog: d.dialog
        };
        h.group.position.copy(npc.pos);
        Game.scene.add(h.group);
        Game.colliders.push({ x: spot.x, z: spot.z, r: 0.6 });
        npc.label = Labels.make('nlabel', '<div class="nname"><span class="qm"></span>' + d.name + '</div><div class="nrole">' + d.role + '</div>');
        npc.qm = npc.label.querySelector('.qm');
        this.list.push(npc);
      }
    },

    update: function (dt) {
      const pp = Player.pos;
      let best = null, bd = 3.4;
      for (const n of this.list) {
        const dx = pp.x - n.pos.x, dz = pp.z - n.pos.z, d = Math.hypot(dx, dz);
        n.phase += dt;
        // idle: napas halus + menoleh ke pemain jika dekat
        n.model.group.position.y = n.pos.y + Math.sin(n.phase * 2) * 0.02;
        n.model.armL.rotation.x = Math.sin(n.phase * 1.5) * 0.06;
        if (d < 7 || n === Dialog.npc) n.heading = lerpAngle(n.heading, Math.atan2(dx, dz), smooth(dt, 6));
        n.model.group.rotation.y = n.heading;
        if (d < bd) { bd = d; best = n; }
      }
      this.near = best;
    },

    interact: function () {
      if (!this.near || UI.modal || Stats.dead) return;
      Dialog.open(this.near);
    }
  };

  const Dialog = {
    npc: null,

    open: function (npc) {
      this.npc = npc;
      this.show(npc.dialog());
      UI.setModal('dialog');
    },

    show: function (node) {
      const npc = this.npc;
      $('dlgName').textContent = npc.name;
      $('dlgRole').textContent = npc.role;
      $('dlgText').textContent = node.text;
      const box = $('dlgChoices');
      box.innerHTML = '';
      const self = this;
      node.choices.forEach(function (c) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = c.label;
        b.addEventListener('click', function () {
          const next = c.run ? c.run() : null;
          if (next && next.text) self.show(next); else self.close();
        });
        box.appendChild(b);
      });
    },

    close: function () {
      this.npc = null;
      UI.setModal(null);
    }
  };

  /* ========================================================
     MONSTER
     ======================================================== */
  function lam(color, emissive) {
    const m = new THREE.MeshLambertMaterial({ color: color, flatShading: true, emissive: emissive || 0x000000 });
    m.userData.be = emissive || 0x000000;
    return m;
  }
  function mbox(w, h, d, mat, x, y, z) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); b.position.set(x, y, z); return b; }

  function buildSlime() {
    const g = new THREE.Group();
    const mat = lam(0x62d65a, 0x0b2a08), eye = lam(0xffffff);
    const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.75, 1), mat);
    body.position.y = 0.55;
    g.add(body);
    const pivot = new THREE.Group();   // mata ikut squash tubuh
    pivot.position.y = 0.55;
    pivot.add(mbox(0.14, 0.2, 0.08, eye, -0.25, 0.2, 0.68));
    pivot.add(mbox(0.14, 0.2, 0.08, eye, 0.25, 0.2, 0.68));
    g.add(pivot);
    return { group: g, mats: [mat, eye], parts: { body: body, eyes: pivot } };
  }

  function buildImp() {
    const g = new THREE.Group();
    const skin = lam(0xd9381e, 0x551100), flame = lam(0xffa23a, 0xff6a00), eye = lam(0xffee66, 0xffee66), horn = lam(0x2a1a14);
    const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 0), skin);
    body.position.y = 1.0;
    g.add(body);
    const fl = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.8, 5), flame);
    fl.position.y = 1.85;
    g.add(fl);
    g.add(mbox(0.12, 0.12, 0.06, eye, -0.2, 1.1, 0.52));
    g.add(mbox(0.12, 0.12, 0.06, eye, 0.2, 1.1, 0.52));
    const hl = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.35, 4), horn); hl.position.set(-0.32, 1.55, 0); hl.rotation.z = 0.5; g.add(hl);
    const hr = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.35, 4), horn); hr.position.set(0.32, 1.55, 0); hr.rotation.z = -0.5; g.add(hr);
    g.add(mbox(0.2, 0.5, 0.2, skin, -0.7, 0.9, 0.1));
    g.add(mbox(0.2, 0.5, 0.2, skin, 0.7, 0.9, 0.1));
    return { group: g, mats: [skin, flame, eye, horn], parts: { body: body, flame: fl } };
  }

  function buildGolem() {
    const g = new THREE.Group();
    const rock = lam(0x7a756c), dark = lam(0x5b5750), glow = lam(0xff9a3a, 0xff7a10);
    g.add(mbox(1.3, 1.4, 0.9, rock, 0, 1.9, 0));
    g.add(mbox(0.65, 0.6, 0.6, dark, 0, 2.95, 0.05));
    g.add(mbox(0.14, 0.12, 0.06, glow, -0.17, 3.0, 0.36));
    g.add(mbox(0.14, 0.12, 0.06, glow, 0.17, 3.0, 0.36));
    g.add(mbox(0.5, 0.4, 0.5, dark, -0.85, 2.55, 0));
    g.add(mbox(0.5, 0.4, 0.5, dark, 0.85, 2.55, 0));
    const mkLimb = function (w, h, d, mat, x, y) {
      const p = new THREE.Group(); p.position.set(x, y, 0); p.add(mbox(w, h, d, mat, 0, -h / 2, 0)); g.add(p); return p;
    };
    const armL = mkLimb(0.45, 1.4, 0.45, rock, -1.0, 2.35);
    const armR = mkLimb(0.45, 1.4, 0.45, rock, 1.0, 2.35);
    const legL = mkLimb(0.5, 1.2, 0.5, dark, -0.38, 1.2);
    const legR = mkLimb(0.5, 1.2, 0.5, dark, 0.38, 1.2);
    return { group: g, mats: [rock, dark, glow], parts: { armL: armL, armR: armR, legL: legL, legR: legR } };
  }

  const MONSTER_TYPES = {
    slime: {
      id: 'slime', name: 'Slime', build: buildSlime, hp: 40, dmg: 6, speed: 1.6, chaseSpeed: 3.2,
      detect: 11, range: 1.6, atkCd: 1.6, windup: 0.4, leash: 30, patrol: 6, radius: 0.8, hover: 0, labelY: 1.9,
      exp: 15, respawn: 18, weak: 'fire', resist: 'water',
      loot: [{ id: 'core', chance: 0.7, min: 1, max: 1 }], gold: [2, 5]
    },
    imp: {
      id: 'imp', name: 'Ember Imp', build: buildImp, hp: 90, dmg: 12, speed: 2.2, chaseSpeed: 3.6,
      detect: 14, range: 9, atkCd: 2.2, windup: 0.55, leash: 34, patrol: 7, radius: 0.65, hover: 0.5, labelY: 2.9, ranged: true,
      exp: 60, respawn: 35, weak: 'ice', resist: 'fire',
      loot: [{ id: 'fire', chance: 1, min: 1, max: 1 }, { id: 'core', chance: 0.5, min: 1, max: 1 }], gold: [8, 15]
    },
    golem: {
      id: 'golem', name: 'Golem Batu', build: buildGolem, hp: 180, dmg: 18, speed: 1.3, chaseSpeed: 2.4,
      detect: 11, range: 2.6, atkCd: 2.4, windup: 0.8, leash: 32, patrol: 5, radius: 1.15, hover: 0, labelY: 4.1,
      exp: 90, respawn: 40, weak: 'water', resist: 'lightning',
      loot: [{ id: 'stone', chance: 0.8, min: 1, max: 2 }, { id: 'core', chance: 1, min: 1, max: 1 }], gold: [10, 20]
    }
  };

  // Posisi awal (sudut dalam radian, jarak dari tengah pulau)
  const SPAWNS = [
    ['slime', 0.5, 26], ['slime', 0.85, 30], ['slime', 0.25, 34], ['slime', 1.2, 28], ['slime', -0.25, 31], ['slime', 1.0, 22], ['slime', 0.6, 38],
    ['imp', 2.2, 52], ['imp', 2.5, 56], ['imp', 1.95, 58],
    ['golem', -2.2, 48], ['golem', -2.6, 52], ['golem', -1.85, 56], ['golem', -2.4, 40]
  ];

  const Monsters = {
    list: [], projs: [],
    pgeo: null,

    init: function () {
      for (const s of SPAWNS) {
        const def = MONSTER_TYPES[s[0]];
        const want = findFreeSpot(Math.cos(s[1]) * s[2], Math.sin(s[1]) * s[2], def.radius + 1);
        this.spawn(def, want.x, want.z);
      }
    },

    spawn: function (def, x, z) {
      const b = def.build();
      const m = {
        def: def, group: b.group, mats: b.mats, parts: b.parts,
        home: { x: x, z: z }, pos: new THREE.Vector3(x, Game.heightAt(x, z), z),
        hp: def.hp, maxHp: def.hp, radius: def.radius,
        state: 'patrol', heading: rand(0, 6.28), phase: rand(0, 6), pause: rand(0.5, 2.5), wTarget: null, walkT: 0,
        atkCd: 1, windT: 0, aggroT: 0, stunT: 0, status: {}, kb: new THREE.Vector3(),
        flash: 0, dead: false, deathT: 0, respawnT: 0, moving: false, slamT: 0
      };
      m.group.position.copy(m.pos);
      Game.scene.add(m.group);
      const weak = ELEMENTS[def.weak] ? ELEMENTS[def.weak].name : '';
      m.label = Labels.make('mlabel', '<div class="mname">' + def.name + '</div><div class="mweak">Lemah: ' + weak + '</div><div class="mbar"><i></i></div>');
      m.bar = m.label.querySelector('i');
      this.list.push(m);
      return m;
    },

    /* ----- menerima damage ----- */
    hurt: function (m, d, elId, sk, src) {
      if (m.dead) return;
      let amount = d.amount, tag = d.crit ? 'crit' : 'hit';
      if (m.def.weak === elId) { amount = Math.round(amount * 1.35); tag = 'weak'; }
      else if (m.def.resist === elId) { amount = Math.max(1, Math.round(amount * 0.7)); tag = 'resist'; }
      m.hp -= amount;
      m.flash = 0.12;
      m.aggroT = 8;
      if (m.state === 'patrol' || m.state === 'return') m.state = 'chase';
      Labels.floater(m.pos, m.def.labelY - 0.4, amount + (d.crit ? '!' : ''), tag);

      if (sk) {
        if (sk.burn) m.status.burn = { t: sk.burn.t, dmg: sk.burn.dps * Stats.atk, tick: 0.5 };
        if (sk.slow) m.status.slow = { t: sk.slow.t, f: sk.slow.f };
        if (sk.stun) { m.stunT = Math.max(m.stunT, sk.stun); if (m.state === 'windup') m.state = 'chase'; }
        if (sk.knock && src) {
          let dx = m.pos.x - src.x, dz = m.pos.z - src.z;
          const l = Math.hypot(dx, dz) || 1;
          const sign = sk.knock > 0 ? 1 : -1;
          m.kb.set(dx / l * sign, 0, dz / l * sign).multiplyScalar(Math.abs(sk.knock) * 6);
        }
      }
      if (m.hp <= 0) this.kill(m);
    },

    dot: function (m, amount) {
      amount = Math.max(1, Math.round(amount));
      m.hp -= amount;
      Labels.floater(m.pos, m.def.labelY - 0.4, String(amount), 'burn');
      if (m.hp <= 0) this.kill(m);
    },

    kill: function (m) {
      if (m.dead) return;
      m.dead = true;
      m.state = 'dead';
      m.deathT = 0.6;
      m.respawnT = m.def.respawn;
      m.status = {};
      m.hp = 0;
      Stats.addExp(m.def.exp);
      Labels.floater(Player.pos, 2.9, '+' + m.def.exp + ' EXP', 'exp');
      FX.burst(m.pos, 0xffffff, 10, 5, 0.6);
      // loot
      const gold = Math.round(rand(m.def.gold[0], m.def.gold[1]));
      Inventory.add('gold', gold);
      const got = ['+' + gold + ' Gold'];
      for (const l of m.def.loot) {
        if (Math.random() <= l.chance) {
          const n = Math.round(rand(l.min, l.max));
          Inventory.add(l.id, n);
          got.push('+' + n + ' ' + ITEM_DEFS[l.id].name);
        }
      }
      UI.toast(m.def.name + ' kalah: ' + got.join(', '), 'good');
      Quests.onKill(m.def.id);
    },

    /* ----- gerak di tanah, tidak masuk air, menabrak pohon/batu ----- */
    shift: function (m, dx, dz) {
      const nx = m.pos.x + dx, nz = m.pos.z + dz;
      if (Game.heightAt(nx, nz) > 0.6) { m.pos.x = nx; m.pos.z = nz; }
      const pr = m.radius * 0.6;
      for (const c of Game.colliders) {
        const cx = m.pos.x - c.x, cz = m.pos.z - c.z, min = pr + c.r;
        const d2 = cx * cx + cz * cz;
        if (d2 < min * min) {
          const d = Math.sqrt(d2) || 0.0001;
          m.pos.x = c.x + cx / d * min;
          m.pos.z = c.z + cz / d * min;
        }
      }
    },

    step: function (m, nx, nz, speed, dt) {
      this.shift(m, nx * speed * dt, nz * speed * dt);
      m.moving = true;
    },

    face: function (m, dx, dz, dt) {
      if (dx === 0 && dz === 0) return;
      m.heading = lerpAngle(m.heading, Math.atan2(dx, dz), smooth(dt, 9));
    },

    wander: function (m, dt) {
      m.pause -= dt;
      const D = m.def;
      if (m.wTarget) {
        const dx = m.wTarget.x - m.pos.x, dz = m.wTarget.z - m.pos.z, d = Math.hypot(dx, dz);
        m.walkT -= dt;
        if (d < 0.6 || m.walkT <= 0) { m.wTarget = null; m.pause = rand(1.5, 3.5); }
        else { this.face(m, dx, dz, dt); this.step(m, dx / d, dz / d, D.speed, dt); }
      } else if (m.pause <= 0) {
        const a = rand(0, 6.28), r = rand(2, D.patrol);
        const tx = m.home.x + Math.cos(a) * r, tz = m.home.z + Math.sin(a) * r;
        if (Game.heightAt(tx, tz) > 1.0) { m.wTarget = { x: tx, z: tz }; m.walkT = 7; }
        else m.pause = 0.5;
      }
    },

    /* ----- serangan monster ----- */
    strike: function (m) {
      const D = m.def, pp = Player.pos;
      const dx = pp.x - m.pos.x, dz = pp.z - m.pos.z, d = Math.hypot(dx, dz) || 1;
      if (D.id === 'slime') {
        if (d <= D.range + 0.7) Stats.hurt(D.dmg);
        FX.burst(m.pos, 0x62d65a, 6, 3, 0.4);
      } else if (D.id === 'imp') {
        this.shoot(m, dx / d, dz / d);
      } else {
        const fx = m.pos.x + Math.sin(m.heading) * 1.9, fz = m.pos.z + Math.cos(m.heading) * 1.9;
        FX.ring({ x: fx, z: fz }, 2.8, 0xc9a468, 0.5, 'expand');
        FX.burst({ x: fx, y: m.pos.y, z: fz }, 0xc9a468, 10, 5, 0.6);
        if (Math.hypot(pp.x - fx, pp.z - fz) < 2.8 + 0.4) Stats.hurt(D.dmg);
        m.slamT = 0.4;
      }
    },

    shoot: function (m, dx, dz) {
      const mesh = new THREE.Mesh(geo.sphere, new THREE.MeshBasicMaterial({ color: 0xff7a30 }));
      mesh.scale.setScalar(0.3);
      Game.scene.add(mesh);
      this.projs.push({ mesh: mesh, x: m.pos.x + dx * 0.8, z: m.pos.z + dz * 0.8, dx: dx, dz: dz, speed: 11, life: 1.8, dmg: m.def.dmg });
    },

    /* ----- update tiap frame ----- */
    update: function (dt) {
      const pp = Player.pos;

      // peluru monster
      for (let i = this.projs.length - 1; i >= 0; i--) {
        const p = this.projs[i];
        p.x += p.dx * p.speed * dt; p.z += p.dz * p.speed * dt; p.life -= dt;
        p.mesh.position.set(p.x, Game.heightAt(p.x, p.z) + 1.2, p.z);
        let done = p.life <= 0;
        if (!Stats.dead && Math.hypot(p.x - pp.x, p.z - pp.z) < 0.9) { Stats.hurt(p.dmg); FX.burst(p.mesh.position, 0xff7a30, 6, 4, 0.4); done = true; }
        if (done) { Game.scene.remove(p.mesh); p.mesh.material.dispose(); this.projs.splice(i, 1); }
      }

      for (const m of this.list) {
        if (m.dead) { this.updateDead(m, dt); continue; }
        const D = m.def, st = m.status;
        m.moving = false;
        m.flash = Math.max(0, m.flash - dt);
        m.atkCd = Math.max(0, m.atkCd - dt);
        m.aggroT = Math.max(0, m.aggroT - dt);
        m.slamT = Math.max(0, m.slamT - dt);

        // status
        if (st.burn) {
          st.burn.t -= dt; st.burn.tick -= dt;
          if (st.burn.tick <= 0) { st.burn.tick += 0.5; this.dot(m, st.burn.dmg * 0.5); if (m.dead) continue; }
          if (st.burn.t <= 0) delete st.burn;
        }
        if (st.slow) { st.slow.t -= dt; if (st.slow.t <= 0) delete st.slow; }
        m.stunT = Math.max(0, m.stunT - dt);
        const slowF = st.slow ? st.slow.f : 1;

        // dorongan (knockback / tarikan)
        if (m.kb.lengthSq() > 0.05) { this.shift(m, m.kb.x * dt, m.kb.z * dt); m.kb.multiplyScalar(Math.exp(-6 * dt)); }

        const dx = pp.x - m.pos.x, dz = pp.z - m.pos.z, dp = Math.hypot(dx, dz) || 0.0001;

        if (m.stunT <= 0) {
          if (Stats.dead && m.state !== 'return') m.state = 'return';

          if (m.state === 'patrol') {
            if (!Stats.dead && (dp < D.detect || (m.aggroT > 0 && dp < 26))) m.state = 'chase';
            else this.wander(m, dt);
          }
          if (m.state === 'chase') {
            const hd = Math.hypot(m.pos.x - m.home.x, m.pos.z - m.home.z);
            if (Stats.dead || hd > D.leash || (dp > D.detect * 1.8 && m.aggroT <= 0)) m.state = 'return';
            else {
              this.face(m, dx, dz, dt);
              const want = D.ranged ? D.range - 1 : D.range * 0.85;
              if (dp <= D.range && m.atkCd <= 0) { m.state = 'windup'; m.windT = D.windup; }
              else if (dp > want) this.step(m, dx / dp, dz / dp, D.chaseSpeed * slowF, dt);
              else if (D.ranged && dp < 3.5) this.step(m, -dx / dp, -dz / dp, D.speed * slowF, dt);
            }
          }
          if (m.state === 'windup') {
            this.face(m, dx, dz, dt);
            m.windT -= dt;
            if (m.windT <= 0) { this.strike(m); m.atkCd = D.atkCd; m.state = 'chase'; }
          }
          if (m.state === 'return') {
            const hx = m.home.x - m.pos.x, hz = m.home.z - m.pos.z, hd = Math.hypot(hx, hz);
            m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.15 * dt);
            if (hd < 1.2) { m.state = 'patrol'; m.pause = 1; m.wTarget = null; }
            else { this.face(m, hx, hz, dt); this.step(m, hx / hd, hz / hd, D.chaseSpeed * slowF, dt); }
          }
        }

        this.animate(m, dt);
        m.pos.y = Game.heightAt(m.pos.x, m.pos.z);
        m.group.position.set(m.pos.x, m.pos.y + D.hover + (D.id === 'imp' ? Math.sin(Game.time * 3 + m.phase) * 0.12 : 0), m.pos.z);
        m.group.rotation.y = m.heading;
        for (const mt of m.mats) mt.emissive.setHex(m.flash > 0 ? 0x888888 : (mt.userData.be || 0));
      }
    },

    animate: function (m, dt) {
      m.phase += dt * (m.moving ? 10 : 2.5);
      const p = m.parts, s = Math.sin(m.phase);
      if (m.def.id === 'slime') {
        const w = m.state === 'windup';
        p.body.scale.set(w ? 1.25 : 1 + 0.08 * s, w ? 0.55 : 0.8 - 0.1 * s, w ? 1.25 : 1 + 0.08 * s);
        p.eyes.scale.y = p.body.scale.y / 0.8;
      } else if (m.def.id === 'imp') {
        p.flame.scale.set(1, (m.state === 'windup' ? 1.9 : 1) + 0.25 * Math.sin(m.phase * 3), 1);
      } else {
        const swing = m.moving ? s * 0.5 : 0;
        p.legL.rotation.x = swing; p.legR.rotation.x = -swing;
        let arm = -swing * 0.6;
        if (m.state === 'windup') arm = -2.4;
        else if (m.slamT > 0) arm = 0.9;
        p.armL.rotation.x += (arm - p.armL.rotation.x) * smooth(dt, 18);
        p.armR.rotation.x += (arm - p.armR.rotation.x) * smooth(dt, 18);
      }
    },

    updateDead: function (m, dt) {
      if (m.deathT > 0) {
        m.deathT -= dt;
        const k = Math.max(0, m.deathT / 0.6);
        m.group.scale.setScalar(Math.max(0.001, k));
        if (m.deathT <= 0) m.group.visible = false;
        return;
      }
      m.respawnT -= dt;
      if (m.respawnT <= 0 && Math.hypot(Player.pos.x - m.home.x, Player.pos.z - m.home.z) > 12) {
        m.dead = false; m.hp = m.maxHp; m.state = 'patrol'; m.status = {}; m.stunT = 0; m.kb.set(0, 0, 0);
        m.pos.set(m.home.x, Game.heightAt(m.home.x, m.home.z), m.home.z);
        m.group.scale.setScalar(1); m.group.visible = true; m.wTarget = null; m.pause = 1; m.atkCd = 1;
      }
    }
  };

  /* ========================================================
     COMBAT: basic attack, skill, ultimate, damage, cooldown
     ======================================================== */
  const projMats = {};
  function projMat(color) {
    if (!projMats[color]) {
      projMats[color] = {
        core: new THREE.MeshBasicMaterial({ color: color }),
        halo: new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.3, depthWrite: false })
      };
    }
    return projMats[color];
  }

  const Combat = {
    element: 'fire', cd: {}, timers: [], projs: [], dash: null, buff: null, orb: null,

    init: function () {
      Player.heading = Math.PI;      // menghadap menjauhi kamera saat mulai
      const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.15, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      orb.position.set(0, -0.8, 0.12);
      Player.parts.armR.add(orb);
      this.orb = orb;
      this.setElement('fire');
    },

    setElement: function (id, fromUser) {
      this.element = id;
      this.orb.material.color.setHex(ELEMENTS[id].color);
      document.documentElement.style.setProperty('--ec', ELEMENTS[id].css);
      if (UI.ready) UI.refreshSkills();
      if (fromUser) FX.ring(Player.pos, 1.8, ELEMENTS[id].color, 0.45, 'expand');
    },

    canAct: function () { return !Stats.dead && !UI.modal && !this.dash; },

    dmg: function (mul) {
      const crit = Math.random() < Stats.crit;
      const amount = Math.max(1, Math.round(Stats.atk * mul * rand(0.9, 1.1) * (crit ? 1.6 : 1)));
      return { amount: amount, crit: crit };
    },

    later: function (delay, fn) { this.timers.push({ t: delay, fn: fn }); },

    /* arah bidik: monster terdekat yang diprioritaskan di depan, jika tidak ada pakai arah hadap */
    aim: function () {
      const pp = Player.pos, h = Player.heading;
      const fx = Math.sin(h), fz = Math.cos(h);
      let best = null, bs = Infinity;
      for (const m of Monsters.list) {
        if (m.dead) continue;
        const dx = m.pos.x - pp.x, dz = m.pos.z - pp.z, d = Math.hypot(dx, dz);
        if (d > 18 || d < 0.001) continue;
        const score = d - ((dx * fx + dz * fz) / d) * 4;
        if (score < bs) { bs = score; best = m; }
      }
      if (best) {
        const dx = best.pos.x - pp.x, dz = best.pos.z - pp.z, d = Math.hypot(dx, dz);
        return { dir: new THREE.Vector3(dx / d, 0, dz / d), target: best };
      }
      return { dir: new THREE.Vector3(fx, 0, fz), target: null };
    },

    /* slot: 'basic' | 's1' | 's2' | 'ult' */
    cast: function (slot) {
      if (!this.canAct()) return false;
      const el = ELEMENTS[this.element], sk = el[slot], key = el.id + ':' + slot;
      if ((this.cd[key] || 0) > 0) return false;
      if (Stats.mp < sk.mana) { UI.toast('Mana tidak cukup', 'warn'); UI.noMana(slot); return false; }
      const aim = this.aim();
      if (sk.type === 'chain' && !aim.target) { UI.toast('Tidak ada target di dekat', 'warn'); return false; }

      Stats.mp -= sk.mana;
      this.cd[key] = sk.cd;
      Player.heading = Math.atan2(aim.dir.x, aim.dir.z);
      Player.attackT = 0.28;
      const pp = Player.pos;

      switch (sk.type) {
        case 'proj': this.shoot(el, sk, aim.dir); break;
        case 'aoe': {
          const c = sk.at === 'self' ? pp.clone() : (aim.target ? aim.target.pos.clone() : pp.clone().addScaledVector(aim.dir, 5));
          this.aoe(c, sk, el);
          break;
        }
        case 'heal':
          Stats.heal(Math.round(Stats.maxHp * sk.pct));
          FX.ring(pp, 3, el.color, 0.8, 'expand');
          FX.burst(pp, el.color, 14, 4, 0.9);
          break;
        case 'buff':
          this.buff = { t: sk.t, defMul: sk.defMul };
          FX.ring(pp, 2.5, el.color, 0.8, 'expand');
          FX.burst(pp, el.color, 12, 3, 0.8);
          UI.toast('Pertahanan naik ' + Math.round((sk.defMul - 1) * 100) + '% selama ' + sk.t + ' detik', 'good');
          break;
        case 'dash':
          this.dash = { t: 0.2, speed: sk.dist / 0.2, dir: aim.dir.clone(), hit: new Set(), sk: sk, el: el };
          Player.locked = true;
          break;
        case 'chain': this.chain(el, sk, aim.target); break;
      }
      return true;
    },

    shoot: function (el, sk, dir) {
      const pm = projMat(el.color);
      const g = new THREE.Group();
      const core = new THREE.Mesh(geo.sphere, pm.core); core.scale.setScalar(sk.size);
      const halo = new THREE.Mesh(geo.sphere, pm.halo); halo.scale.setScalar(sk.size * 1.8);
      g.add(core, halo);
      Game.scene.add(g);
      const pp = Player.pos;
      this.projs.push({
        mesh: g, x: pp.x + dir.x * 0.8, z: pp.z + dir.z * 0.8, dx: dir.x, dz: dir.z,
        speed: sk.speed, life: sk.range / sk.speed, sk: sk, el: el, size: sk.size, hit: new Set()
      });
    },

    aoe: function (center, sk, el) {
      const ticks = sk.ticks || 1, itv = sk.interval || 0, delay = sk.delay || 0;
      const total = delay + (ticks - 1) * itv;
      FX.ring(center, sk.radius, el.color, Math.max(0.2, total + 0.05), 'telegraph');
      if (sk.drop) FX.drop(center, delay, el.color);
      const self = this;
      for (let i = 0; i < ticks; i++) this.later(delay + i * itv, function () { self.aoeHit(center, sk, el, ticks); });
    },

    aoeHit: function (center, sk, el, ticks) {
      FX.ring(center, sk.radius, el.color, 0.45, 'expand');
      FX.burst({ x: center.x, y: center.y, z: center.z }, el.color, 10, 7, 0.6);
      if (sk.bolt) {
        if (ticks === 1) FX.pillar(center, el.color, 0.3, 14, 0.4);
        else for (let b = 0; b < 2; b++) {
          const a = rand(0, 6.28), r = Math.sqrt(Math.random()) * sk.radius;
          FX.pillar({ x: center.x + Math.cos(a) * r, z: center.z + Math.sin(a) * r }, el.color, 0.3, 14, 0.35);
        }
      }
      for (const m of Monsters.list) {
        if (m.dead) continue;
        const d = Math.hypot(m.pos.x - center.x, m.pos.z - center.z) - m.radius;
        if (d > sk.radius) continue;
        Monsters.hurt(m, this.dmg(sk.mul), el.id, sk, center);
      }
    },

    chain: function (el, sk, first) {
      const hit = new Set();
      let cur = first, from = Player.pos.clone(); from.y += 1.3;
      for (let i = 0; i <= sk.jumps && cur; i++) {
        hit.add(cur);
        const to = cur.pos.clone(); to.y += 1.1;
        FX.bolt(from, to, el.color, 0.25);
        Monsters.hurt(cur, this.dmg(sk.mul * Math.pow(0.85, i)), el.id, sk, Player.pos);
        from = to;
        // target berikutnya: monster terdekat yang belum tersambar
        let next = null, nd = 8;
        for (const m of Monsters.list) {
          if (m.dead || hit.has(m)) continue;
          const d = Math.hypot(m.pos.x - cur.pos.x, m.pos.z - cur.pos.z);
          if (d < nd) { nd = d; next = m; }
        }
        cur = next;
      }
    },

    explode: function (p) {
      const c = { x: p.x, y: Game.heightAt(p.x, p.z), z: p.z };
      this.aoeHit(c, { radius: p.sk.explode, mul: p.sk.mul * 0.5, burn: p.sk.burn }, p.el, 1);
    },

    update: function (dt) {
      for (const k in this.cd) if (this.cd[k] > 0) this.cd[k] = Math.max(0, this.cd[k] - dt);

      if (this.buff) { this.buff.t -= dt; if (this.buff.t <= 0) this.buff = null; }

      for (let i = this.timers.length - 1; i >= 0; i--) {
        const t = this.timers[i];
        t.t -= dt;
        if (t.t <= 0) { this.timers.splice(i, 1); t.fn(); }
      }

      if (Input.attackHeld && this.canAct()) this.cast('basic');

      // dash angin
      if (this.dash) {
        const d = this.dash, step = d.speed * dt;
        d.t -= dt;
        const nx = Player.pos.x + d.dir.x * step, nz = Player.pos.z + d.dir.z * step;
        if (Game.heightAt(nx, nz) > Config.walkableMin) { Player.pos.x = nx; Player.pos.z = nz; }
        Player.resolveCollisions(Game);
        Player.pos.y = Game.heightAt(Player.pos.x, Player.pos.z);
        Player.model.position.copy(Player.pos);
        Stats.iframe = Math.max(Stats.iframe, 0.15);
        Player.attackT = 0.1;
        if (Math.random() < 0.8) FX.burst(Player.pos, d.el.color, 2, 2, 0.3);
        for (const m of Monsters.list) {
          if (m.dead || d.hit.has(m)) continue;
          if (Math.hypot(m.pos.x - Player.pos.x, m.pos.z - Player.pos.z) < m.radius + 1.0) {
            d.hit.add(m);
            Monsters.hurt(m, this.dmg(d.sk.mul), d.el.id, d.sk, Player.pos);
            FX.burst(m.pos, d.el.color, 8, 5, 0.4);
          }
        }
        if (d.t <= 0) this.dash = null;
      }

      // peluru pemain
      for (let i = this.projs.length - 1; i >= 0; i--) {
        const p = this.projs[i];
        p.x += p.dx * p.speed * dt; p.z += p.dz * p.speed * dt; p.life -= dt;
        p.mesh.position.set(p.x, Game.heightAt(p.x, p.z) + 1.1, p.z);
        let done = p.life <= 0;
        for (const m of Monsters.list) {
          if (m.dead || p.hit.has(m)) continue;
          if (Math.hypot(m.pos.x - p.x, m.pos.z - p.z) < m.radius + p.size) {
            p.hit.add(m);
            Monsters.hurt(m, this.dmg(p.sk.mul), p.el.id, p.sk, { x: p.x, z: p.z });
            FX.burst(p.mesh.position, p.el.color, 6, 4, 0.4);
            if (!p.sk.pierce) { done = true; break; }
          }
        }
        if (done) {
          if (p.sk.explode) this.explode(p);
          Game.scene.remove(p.mesh);
          this.projs.splice(i, 1);
        }
      }
    }
  };

  /* ========================================================
     UI: HUD, tombol, modal
     ======================================================== */
  function setText(el, s) { if (el._t !== s) { el.textContent = s; el._t = s; } }

  const UI = {
    ready: false, modal: null, el: {},

    init: function () {
      const e = this.el;
      ['lvText', 'buffText', 'hpFill', 'hpText', 'mpFill', 'mpText', 'expFill', 'expText',
        'qName', 'qDesc', 'qProg', 'btnInteract', 'btnAttack', 'btnSkill1', 'btnSkill2', 'btnUlt',
        'bnAttack', 'bnSkill1', 'bnSkill2', 'bnUlt', 'dialog', 'inventory', 'invStats', 'invList',
        'toasts', 'banner', 'hurtFlash', 'deathBox', 'elemBar'].forEach(function (id) { e[id] = $(id); });

      // pemilih elemen
      this.ebtns = {};
      const self = this;
      ORDER.forEach(function (id) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'ebtn';
        b.textContent = ELEMENTS[id].name;
        b.style.setProperty('--c', ELEMENTS[id].css);
        b.addEventListener('pointerdown', function (ev) { ev.preventDefault(); if (!self.modal && !Stats.dead) Combat.setElement(id, true); });
        e.elemBar.appendChild(b);
        self.ebtns[id] = b;
      });

      // tombol aksi
      const press = function (btn, fn, hold) {
        btn.addEventListener('pointerdown', function (ev) {
          ev.preventDefault();
          btn.classList.add('pressed');
          if (hold) hold(true);
          fn();
        });
        const up = function () { btn.classList.remove('pressed'); if (hold) hold(false); };
        btn.addEventListener('pointerup', up);
        btn.addEventListener('pointercancel', up);
        btn.addEventListener('pointerleave', up);
      };
      press(e.btnAttack, function () { Combat.cast('basic'); }, function (v) { Input.attackHeld = v; });
      press(e.btnSkill1, function () { Combat.cast('s1'); });
      press(e.btnSkill2, function () { Combat.cast('s2'); });
      press(e.btnUlt, function () { Combat.cast('ult'); });
      e.btnInteract.addEventListener('pointerdown', function (ev) { ev.preventDefault(); NPCs.interact(); });
      $('btnBag').addEventListener('pointerdown', function (ev) { ev.preventDefault(); self.toggleInventory(); });
      $('invClose').addEventListener('click', function () { self.setModal(null); });
      $('btnRespawn').addEventListener('click', function () { Stats.respawn(); });

      // keyboard (tes di komputer)
      window.addEventListener('keydown', function (ev) {
        if (ev.repeat) return;
        switch (ev.code) {
          case 'KeyJ': Input.attackHeld = true; Combat.cast('basic'); break;
          case 'Digit1': Combat.cast('s1'); break;
          case 'Digit2': Combat.cast('s2'); break;
          case 'Digit3': Combat.cast('ult'); break;
          case 'KeyE': NPCs.interact(); break;
          case 'KeyI': self.toggleInventory(); break;
          case 'KeyQ': if (!self.modal && !Stats.dead) Combat.setElement(ORDER[(ORDER.indexOf(Combat.element) + 1) % ORDER.length], true); break;
        }
      });
      window.addEventListener('keyup', function (ev) { if (ev.code === 'KeyJ') Input.attackHeld = false; });

      this.ready = true;
      this.refreshSkills();
    },

    toast: function (text, cls) {
      const d = document.createElement('div');
      d.className = 'toast ' + (cls || '');
      d.textContent = text;
      this.el.toasts.appendChild(d);
      while (this.el.toasts.children.length > 4) this.el.toasts.removeChild(this.el.toasts.firstChild);
      setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 2600);
    },

    banner: function (text) {
      const b = this.el.banner;
      b.textContent = text;
      b.classList.remove('show');
      void b.offsetWidth;
      b.classList.add('show');
    },

    flash: function () {
      const f = this.el.hurtFlash;
      f.classList.remove('on');
      void f.offsetWidth;
      f.classList.add('on');
    },

    noMana: function (slot) {
      const map = { s1: 'btnSkill1', s2: 'btnSkill2', ult: 'btnUlt' };
      const b = this.el[map[slot]];
      if (!b) return;
      b.classList.add('nomana');
      setTimeout(function () { b.classList.remove('nomana'); }, 300);
    },

    refreshSkills: function () {
      const el = ELEMENTS[Combat.element];
      this.el.bnAttack.textContent = el.basic.name;
      this.el.bnSkill1.textContent = el.s1.name;
      this.el.bnSkill2.textContent = el.s2.name;
      this.el.bnUlt.textContent = el.ult.name;
      for (const id in this.ebtns) this.ebtns[id].classList.toggle('sel', id === Combat.element);
    },

    showDeath: function (v) { this.el.deathBox.style.display = v ? 'flex' : 'none'; },

    setModal: function (name) {
      this.modal = name;
      this.el.dialog.style.display = name === 'dialog' ? 'block' : 'none';
      this.el.inventory.style.display = name === 'inventory' ? 'block' : 'none';
      if (name) { Input.attackHeld = false; Player.locked = true; }
      if (name === 'inventory') this.renderInventory();
    },

    toggleInventory: function () {
      if (Stats.dead) return;
      if (this.modal === 'inventory') this.setModal(null);
      else if (!this.modal) this.setModal('inventory');
    },

    renderInventory: function () {
      const s = Stats;
      this.el.invStats.innerHTML =
        '<div>Level<b>' + s.level + '</b></div><div>HP<b>' + Math.ceil(s.hp) + '/' + s.maxHp + '</b></div>' +
        '<div>MP<b>' + Math.floor(s.mp) + '/' + s.maxMp + '</b></div><div>EXP<b>' + s.exp + '/' + (s.level >= MAX_LEVEL ? 'MAX' : s.expNext) + '</b></div>' +
        '<div>ATK<b>' + s.atk + '</b></div><div>DEF<b>' + Math.round(s.def) + '</b></div>' +
        '<div>Krit<b>' + Math.round(s.crit * 100) + '%</b></div><div>Elemen<b>' + ELEMENTS[Combat.element].name + '</b></div>';
      const list = this.el.invList;
      list.innerHTML = '';
      ITEM_ORDER.forEach(function (id) {
        const def = ITEM_DEFS[id], n = Inventory.count(id);
        const row = document.createElement('div');
        row.className = 'invrow';
        row.innerHTML = '<span class="dot" style="background:' + def.color + '"></span><div class="nm">' + def.name + '<small>' + def.desc + '</small></div><div class="qty">' + n + '</div>';
        if (def.usable && n > 0) {
          const b = document.createElement('button');
          b.type = 'button'; b.textContent = 'PAKAI';
          b.addEventListener('click', function () { Inventory.use(id); });
          row.appendChild(b);
        }
        list.appendChild(row);
      });
    },

    update: function () {
      const e = this.el, s = Stats;
      Player.locked = !!this.modal || s.dead || !!Combat.dash;

      e.hpFill.style.width = (s.hp / s.maxHp * 100).toFixed(1) + '%';
      e.mpFill.style.width = (s.mp / s.maxMp * 100).toFixed(1) + '%';
      e.expFill.style.width = (s.level >= MAX_LEVEL ? 100 : s.exp / s.expNext * 100).toFixed(1) + '%';
      setText(e.hpText, Math.ceil(s.hp) + '/' + s.maxHp);
      setText(e.mpText, Math.floor(s.mp) + '/' + s.maxMp);
      setText(e.expText, s.level >= MAX_LEVEL ? 'MAX' : s.exp + '/' + s.expNext);
      setText(e.lvText, 'Lv ' + s.level + '  ' + ELEMENTS[Combat.element].name);
      setText(e.buffText, Combat.buff ? 'Perisai ' + Math.ceil(Combat.buff.t) + 'd' : '');

      // quest tracker
      const q = Quests.tracker();
      setText(e.qName, q.name); setText(e.qDesc, q.desc); setText(e.qProg, q.prog);

      // tombol interaksi
      const show = NPCs.near && !this.modal && !s.dead;
      e.btnInteract.style.display = show ? 'block' : 'none';
      if (show) setText(e.btnInteract, 'BICARA: ' + NPCs.near.name);

      // cooldown tombol skill
      const el = ELEMENTS[Combat.element];
      const slots = [['s1', e.btnSkill1], ['s2', e.btnSkill2], ['ult', e.btnUlt]];
      for (const pair of slots) {
        const sk = el[pair[0]], c = Combat.cd[el.id + ':' + pair[0]] || 0;
        const btn = pair[1], cdEl = btn.querySelector('.cd'), ct = btn.querySelector('.ct');
        cdEl.style.height = (c > 0 ? c / sk.cd * 100 : 0).toFixed(0) + '%';
        setText(ct, c > 0 ? String(Math.ceil(c)) : '');
        btn.style.opacity = (c <= 0 && s.mp < sk.mana) ? '0.55' : '1';
      }
      const ca = Combat.cd[el.id + ':basic'] || 0;
      e.btnAttack.style.filter = ca > 0 ? 'brightness(0.8)' : '';
    }
  };

  /* ========================================================
     DAFTAR SISTEM TAMBAHAN (urutan = urutan update)
     ======================================================== */
  try {
    Game.register(Stats)
        .register(Labels)      // init saja; update ada di bawah (setelah kamera)
        .register(Quests)
        .register(NPCs)
        .register(Monsters)
        .register(Combat)
        .register(FX)
        .register(UI)
        .register({ update: function (dt) { Labels.refresh(dt); } });   // label diproyeksikan paling akhir, setelah kamera
    J.rpg = { Stats: Stats, Combat: Combat, Monsters: Monsters, NPCs: NPCs, Quests: Quests, Inventory: Inventory, UI: UI, ELEMENTS: ELEMENTS };
    J.boot();
  } catch (err) {
    console.error(err);
    J.showError('Error RPG: ' + (err && err.message ? err.message : err));
  }

})();
