// Shows the men around the player as 3D figures instead of flat side-view sprites.
// Each look is captured once from the game's own drawing and built in a worker as jointed parts;
// the movement is animated here, every frame.
import * as THREE from 'three';
import { horseParts, HORSE_LEGS } from './horse.js';
import { weaponKind } from './viewmodel.js';

const RANGE = 160;       // metres; further men stay sprites, they are a few pixels high
const DETAIL = 26;  // metres: closer men are the fine model with moving limbs
const WHOLE = DETAIL; // farther men are coarse and one piece: one draw call for all who look alike
const MAX_LOOKS = 260;
const WORKERS = 3;

const HALF = Math.PI / 2;
const SADDLE = 23.5; // height of a rider's hips, in game pixels
const limit = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = t => { t = limit(t, 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

export function createSoldiers3D(M) {
  const api = M.s3;
  if (!api) return null;

  const workers = [];
  let nextWorker = 0;
  // the game's Content-Security-Policy only lets workers start from blob: addresses
  fetch(new URL('./voxel-worker.js', import.meta.url))
    .then(response => response.text())
    .then(code => {
      const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
      for (let i = 0; i < WORKERS; i++) {
        const worker = new Worker(url);
        worker.onmessage = receive;
        workers.push(worker);
      }
    })
    .catch(error => console.warn('[SMM-FirstPerson] 3D soldiers are off', error));

  const material = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true });
  const looks = new Map();    // key -> { parts, joints, used, batches }
  const wanted = new Map();   // man -> look to capture at his next redraw
  const men = new WeakMap();  // man -> animation memory
  const horses = new Map();   // coat -> batches
  let eye = null;
  let hidden = null;
  let frame = 0;
  let dirty = false;
  let hookedScene = null;
  let clock = performance.now();
  let dt = 0;
  let eyeLevel = 0; // height of the eyes of the men on foot, in metres

  const soldier = M.Bb.prototype;
  const legL = soldier.legL;
  let legs = [];
  soldier.legL = function (buffer, ...args) {
    const from = buffer.n;
    const result = legL.call(this, buffer, ...args);
    if (buffer === api.buf[1]) legs.push([from, buffer.n, args[4] ? 'legF' : 'legN']);
    return result;
  };

  const draw = soldier.draw;
  soldier.draw = function (...args) {
    const want = wanted.get(this);
    if (want === undefined) return draw.apply(this, args);
    legs = [];
    window.__smmHead = window.__smmShield = -1;
    // a rider is learnt without his horse, we build that one ourselves
    const type = this.T;
    if (type?.mount) this.T = Object.create(type, { mount: { value: undefined } });
    const result = draw.apply(this, args);
    this.T = type;
    if (type?.mount) this.dirty = true;
    wanted.delete(this);
    if (!(this.flash > 0) && this.alive && !this.down) capture(this, want);
    return result;
  };

  function capture(u, { key, k }) {
    if (looks.has(key) || !workers.length) return;
    const ops = [];
    api.buf.forEach((buffer, layer) => {
      for (let i = 0; i < buffer.n; i++) {
        const o = 8 * i, d = buffer.d;
        let group = '';
        if (layer === 1) {
          const leg = legs.find(([from, to]) => i >= from && i < to);
          if (leg) group = leg[2];
          else if (window.__smmHead >= 0 && i >= window.__smmHead) group = 'head';
        } else if (layer === 2 && window.__smmShield >= 0 && i >= window.__smmShield) group = 'shield';
        ops.push([layer, group, d[o], d[o + 1], d[o + 2], d[o + 3], d[o + 4], d[o + 5], buffer.c[i]]);
      }
    });
    const [ro, zh] = api.cell, cx = ro / 2, dir = u.dir || 1, j = u.j;
    const joints = {};
    for (const name of ['hip', 'chest', 'head', 'sA', 'sB', 'eA', 'eB', 'hA', 'hB', 'kF', 'kN', 'fF', 'fN']) {
      joints[name] = [...j[name]];
    }
    // the same joints in model space: x forward, y up
    const model = {};
    for (const [name, p] of Object.entries(joints)) model[name] = [(p[0] - cx) * dir, zh - p[1]];
    model.wang = -(j.wang || 0);
    looks.set(key, { parts: null, joints: model, used: frame, batches: new Map(), });
    workers[nextWorker++ % workers.length].postMessage({
      key, k, ops, cx, zh, dir, body: u.G?.body, joints,
    });
  }

  function receive({ data }) {
    const look = looks.get(data.key);
    if (!look || !data.parts) return; // unsupported shape: stays null, the sprite is used
    look.parts = {};
    for (const [name, part] of Object.entries(data.parts)) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(part.position, 3));
      geometry.setAttribute('color', new THREE.BufferAttribute(part.color, 3));
      look.parts[name] = geometry;
    }
    const shield = look.parts.shield;
    if (shield) {
      shield.computeBoundingBox();
      look.shieldMid = shield.boundingBox.getCenter(new THREE.Vector3()).toArray();
    }
    look.axis = { weaponN: axisOf(look.parts.weaponN, look.joints.hB), weaponF: axisOf(look.parts.weaponF, look.joints.hA) };
  }

  // which way a long weapon points as it was drawn, seen from the hand; 0 for anything compact
  function axisOf(geometry, hand) {
    if (!geometry) return 0;
    const p = geometry.attributes.position;
    let mx = 0, my = 0, xx = 0, yy = 0, xy = 0;
    for (let i = 0; i < p.count; i++) { mx += p.getX(i) / p.count; my += p.getY(i) / p.count; }
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) - mx, y = p.getY(i) - my;
      xx += x * x;
      yy += y * y;
      xy += x * y;
    }
    const spread = Math.hypot(xx - yy, 2 * xy);
    if (xx + yy + spread < 4 * (xx + yy - spread)) return null;
    const axis = Math.atan2(2 * xy, xx - yy) / 2;
    return Math.cos(axis) * (mx - hand[0]) + Math.sin(axis) * (my - hand[1]) < 0 ? axis + Math.PI : axis;
  }

  // all parts as drawn, joined: for men too far off to see their limbs move
  function join(look) {
    const position = [], color = [];
    for (const [name, geometry] of Object.entries(look.parts)) {
      const p = geometry.attributes.position.array;
      let dx = 0, dy = 0, dz = 0;
      if (name === 'shield') {
        const [x, y, z] = look.shieldMid;
        dx = look.joints.hA[0] + 1 - x;
        dy = look.joints.hA[1] - y;
        dz = -4 - z;
      }
      for (let i = 0; i < p.length; i += 3) position.push(p[i] + dx, p[i + 1] + dy, p[i + 2] + dz);
      for (const c of geometry.attributes.color.array) color.push(c);
    }
    const whole = new THREE.BufferGeometry();
    whole.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    whole.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    return whole;
  }

  // one instanced mesh per part, filled again every frame
  function batch(map, name, geometry) {
    let b = map.get(name);
    if (!b) map.set(name, b = { geometry, mesh: makeMesh(geometry, 16), n: 0 });
    return b;
  }

  function makeMesh(geometry, capacity) {
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.userData.nofp = 1;
    api.scene.add(mesh);
    return mesh;
  }

  const matrix = new THREE.Matrix4(), root = new THREE.Matrix4(), local = new THREE.Matrix4(), tmp = new THREE.Matrix4();
  const quat = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3(), scale = new THREE.Vector3();
  const tint = new THREE.Color();

  function add(b, m, color) {
    if (b.n >= b.mesh.instanceMatrix.count) {
      const old = b.mesh;
      b.mesh = makeMesh(b.geometry, b.n * 2);
      b.mesh.instanceMatrix.array.set(old.instanceMatrix.array);
      for (let i = 0; i < b.n; i++) {
        old.getColorAt(i, tintCopy);
        b.mesh.setColorAt(i, tintCopy);
      }
      api.scene.remove(old);
      old.dispose();
    }
    b.mesh.setMatrixAt(b.n, m);
    b.mesh.setColorAt(b.n, color);
    b.n++;
  }
  const tintCopy = new THREE.Color();

  // part drawn with its captured pivot moved to `to` and turned by `angle` (in the man's side plane)
  function place(look, name, pivot, to, angle, color, shift = 0) {
    const geometry = look.parts[name];
    if (!geometry) return;
    local.makeRotationZ(angle);
    local.setPosition(to[0], to[1], shift);
    local.multiply(tmp.makeTranslation(-pivot[0], -pivot[1], 0));
    add(batch(look.batches, name, geometry), matrix.multiplyMatrices(root, local), color);
  }

  // the same for an arm, swung inwards round its shoulder so that both hands meet on one weapon
  function placeArm(look, name, pivot, to, angle, color, shoulder, side, yaw) {
    const geometry = look.parts[name];
    if (!geometry) return;
    local.makeTranslation(shoulder[0], shoulder[1], side).multiply(tmp.makeRotationY(yaw));
    local.multiply(tmp.makeTranslation(to[0] - shoulder[0], to[1] - shoulder[1], 0));
    local.multiply(tmp.makeRotationZ(angle));
    local.multiply(tmp.makeTranslation(-pivot[0], -pivot[1], -side));
    add(batch(look.batches, name, geometry), matrix.multiplyMatrices(root, local), color);
  }

  // two-bone arm reaching for a point; the elbow hangs below
  function reachFor(shoulder, target, upper, fore) {
    const dx = target[0] - shoulder[0], dy = target[1] - shoulder[1];
    const d = limit(Math.hypot(dx, dy), Math.abs(upper - fore) + .1, upper + fore - .1);
    const a = Math.atan2(dy, dx) - Math.acos(limit((upper * upper + d * d - fore * fore) / (2 * upper * d), -1, 1));
    const elbow = along(shoulder, a, upper);
    return [elbow, a, angleOf(elbow, target)];
  }

  const legLength = j => lengthOf(j.hip, j.kF) + lengthOf(j.kF, j.fF);

  const angleOf = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
  const lengthOf = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const along = (p, angle, length) => [p[0] + Math.cos(angle) * length, p[1] + Math.sin(angle) * length];

  // joint angles for what the man is doing right now; 0 = forward, -90 degrees = down
  function pose(u, s, mounted) {
    const kind = weaponKind(u, M.Gt);
    const gun = kind === 'musket' || kind === 'rifle' || kind === 'bayonet' || kind === 'crossbow';
    const speed = Math.hypot(u.vx3 || 0, u.vz3 || 0);
    s.gait += (limit(speed / 4, 0, 1) - s.gait) * Math.min(1, dt * 8);
    s.step += dt * (4 + speed * 1.7);
    const t = frame / 60 + s.seed;
    const p = { lean: .04 + s.gait * .14 + Math.sin(t * 1.6) * .015, bob: 0, shift: 0 };

    for (const [leg, phase] of [['F', 0], ['N', Math.PI]]) {
      const w = s.step + phase;
      const thigh = -HALF + Math.sin(w) * .75 * s.gait + (leg === 'F' ? -.08 : .1);
      p[`thigh${leg}`] = thigh;
      p[`shin${leg}`] = thigh - Math.max(0, Math.cos(w)) * 1.15 * s.gait - .06;
    }
    p.bob = Math.abs(Math.cos(s.step)) * 1.3 * s.gait - .6 * s.gait;
    const swing = Math.sin(s.step) * .55 * s.gait;
    // [upper arm, forearm] for the far and near arm, and the angle of what each hand holds
    let far = [-HALF - swing, -HALF + .5 - swing], near = [-HALF + swing, -HALF + .5 + swing], hold = .9;
    if (gun) { far = [-HALF + .75, .12]; near = [-HALF + .2, .05]; hold = .2 - s.gait * .1; }
    else if (kind === 'spear') { near = [-HALF + .2, .1]; hold = .12; }
    else if (kind === 'sword' || kind === 'sabre') { near = [-HALF + .35, .25]; hold = 1.15; }
    else if (kind === 'bow') { far = [-HALF + 1, .2]; hold = 1.45; }
    else if (kind === 'pistol') { near = [-HALF + .5, .1]; hold = 0; }
    if (u.shieldy?.()) far = [-HALF + .7, .35];

    const act = u.state === 'act' ? u.act : null;
    if (act) {
      const wind = act.wind || .3, hit = act.act || .12, back = act.rec || .3;
      const w = u.st < wind ? smooth(u.st / wind) : u.st < wind + hit ? 1 - smooth((u.st - wind) / hit) : 0;
      const h = u.st < wind ? 0 : u.st < wind + hit ? smooth((u.st - wind) / hit)
        : 1 - smooth((u.st - wind - hit) / back);
      if (act.A?.missile) {
        // raise the weapon, then the recoil
        const aim = Math.max(w, h);
        if (kind === 'bow') {
          far = [mix(far[0], 0, aim), mix(far[1], 0, aim)];
          near = [mix(near[0], -HALF - .9, aim), mix(near[1], .1, aim)];
          hold = mix(hold, HALF, aim);
        } else {
          hold = mix(hold, 0, aim) + h * .3;
          near = [mix(near[0], -HALF + .5, aim), mix(near[1], .15, aim)];
        }
        p.lean -= h * .1;
      } else if (gun || kind === 'spear') {
        // thrust: draw the weapon well back, then lunge with the whole body
        near = [-HALF + .2 - w * 1.1 + h * 1.5, .1 + w * .2 - h * .05];
        far = [-HALF + .75 - w * .5 + h * .8, .12];
        hold = .08;
        p.lean += -w * .2 + h * .55;
        p.shift = -w * 2 + h * 7;
        p.thighN += h * .7; p.shinN += h * .25; p.thighF -= h * .45;
      } else {
        // cut: arm high over the head, then all the way down across
        near = [-HALF + .35 + w * 2.6 + h * .9, .25 + w * 2.1 - h * .9];
        hold = 1.15 + w * 1.5 - h * 1.9;
        far = [far[0] + w * .3 - h * .4, far[1]];
        p.lean += -w * .28 + h * .6;
        p.shift = -w * 1.5 + h * 5;
        p.thighN += h * .55; p.thighF -= h * .35;
      }
    } else if (u.reload > 0 && u.rlMax > 0) {
      const r = Math.sin((u.rlMax - u.reload) * 7);
      hold = 1.1;
      near = [-HALF + .6 + r * .35, .9 + r * .5];
      far = [-HALF + .5, .5];
    } else if (u.aimB > .5) {
      hold = 0;
      near = [-HALF + .5, .12];
    }
    if (mounted) {
      p.thighF = p.thighN = -.45;
      p.shinF = p.shinN = -HALF - .15;
      p.lean += s.gait * .1;
      p.bob = Math.abs(Math.sin(s.step)) * 1.6 * s.gait;
    }
    [p.upperF, p.foreF] = far;
    [p.upperN, p.foreN] = near;
    p.hold = hold;
    p.twoHands = (gun || kind === 'spear') && !u.shieldy?.();
    return p;
  }

  function stand(u, look, x, y, z, size, light, mounted, own, far) {
    let s = men.get(u);
    if (!s) men.set(u, s = { gait: 0, step: Math.random() * 6, seed: Math.random() * 9, hp: u.hp, hurt: 0, fall: 0, frame: 0 });
    if (u.hp < s.hp - .5) s.hurt = 1;
    s.hp = u.hp;
    s.hurt = Math.max(0, s.hurt - dt * 4);
    // a fresh corpse topples; one already lying when first seen just lies
    const down = !u.alive || u.down;
    s.fall = s.frame ? limit(s.fall + (down ? dt * 3.2 : -dt * 2.5), 0, 1) : down ? 1 : 0;
    s.frame = frame;

    const px = size / api.cell[0];
    const face = u.face || 0;
    quat.setFromAxisAngle(up, -face);
    root.compose(at.set(x, y + s.fall * s.fall * 5 * px, z), quat, scale.setScalar(px));
    const fall = s.fall * s.fall * HALF * .97;
    if (fall) root.multiply(tmp.makeRotationZ(fall));

    tint.copy(light);
    if (s.hurt > 0) tint.lerp(flashColor, s.hurt * .75);
    if (down) tint.multiplyScalar(1 - .25 * s.fall);

    if (mounted) horse(u, s, face, tint);
    if (own) return;

    const j = look.joints;
    const stance = down || mounted ? 'stand' : u.stance;
    if (far && !mounted) {
      look.whole ||= join(look);
      const act = !down && u.state === 'act' && u.act ? u.act : null;
      const lean = act && !act.A?.missile ? (u.st < (act.wind || .3) ? -.15 : .3) : 0;
      if (lean) root.multiply(tmp.makeRotationZ(-lean));
      if (s.gait > .05) root.multiply(tmp.makeTranslation(0, Math.abs(Math.cos(s.step)) * 1.3, 0));
      if (stance === 'prone') root.multiply(tmp.makeTranslation(-legLength(j), 3, 0)).multiply(local.makeRotationZ(-HALF));
      else if (stance === 'kneel') root.multiply(tmp.makeScale(1, .7, 1));
      // stand him up if he was learnt bent over
      root.multiply(tmp.makeTranslation(0, legLength(j), 0))
        .multiply(local.makeRotationZ(HALF - angleOf(j.hip, j.chest)))
        .multiply(tmp.makeTranslation(-j.hip[0], -j.hip[1], 0));
      const speed = Math.hypot(u.vx3 || 0, u.vz3 || 0);
      s.gait = limit(speed / 4, 0, 1);
      s.step += dt * (4 + speed * 1.7);
      add(batch(look.batches, 'whole', look.whole), root, tint);
      return;
    }

    if (!mounted && u.alive && !u.down) {
      // the joint is at the chin, eyes are higher
      const h = Math.min(2.6, (legLength(j) + lengthOf(j.hip, j.head) + 3) * px);
      eyeLevel = eyeLevel ? eyeLevel + (h - eyeLevel) * .01 : h;
    }
    const p = pose(u, s, mounted);
    if (down) Object.assign(p, {
      lean: 0, bob: 0, shift: 0, thighF: -HALF - .2, shinF: -HALF, thighN: -HALF + .25, shinN: -HALF - .3,
      upperF: -HALF - .5, foreF: -HALF, upperN: -HALF + .9, foreN: -HALF + 1.4, hold: .2, twoHands: false,
    });
    p.lean -= s.hurt * .45;   // knocked back by a hit
    p.shift -= s.hurt * 3;

    let height = mounted ? SADDLE : legLength(j) + p.bob;
    if (stance === 'kneel') {
      p.thighN = -.15; p.shinN = -HALF;
      p.thighF = -HALF - .1; p.shinF = -HALF - 1.45;
      height -= lengthOf(j.kF, j.fF);
    } else if (stance === 'prone') {
      // lie on the belly, weapon forward
      root.multiply(tmp.makeTranslation(-legLength(j), 3, 0)).multiply(local.makeRotationZ(-HALF));
      p.thighF = p.shinF = -HALF - .08;
      p.thighN = p.shinN = -HALF + .08;
      p.upperF = p.upperN = HALF - .9;
      p.foreF = p.foreN = p.hold = HALF;
      p.lean = p.bob = p.shift = 0;
    }
    const hip = [j.hip[0] + p.shift, height];
    // leaning forward turns the body clockwise; the captured torso may itself be bent
    const turn = -p.lean + HALF - angleOf(j.hip, j.chest);
    const cos = Math.cos(turn), sin = Math.sin(turn);
    const onBody = q => {
      const dx = q[0] - j.hip[0], dy = q[1] - j.hip[1];
      return [hip[0] + dx * cos - dy * sin, hip[1] + dx * sin + dy * cos];
    };
    place(look, 'body', j.hip, hip, turn, tint);
    for (const leg of ['F', 'N']) {
      const k = j[`k${leg}`], f = j[`f${leg}`];
      const thigh = lengthOf(j.hip, k), knee = along(hip, p[`thigh${leg}`], thigh);
      place(look, `thigh${leg}`, j.hip, hip, p[`thigh${leg}`] - angleOf(j.hip, k), tint);
      place(look, `shin${leg}`, k, knee, p[`shin${leg}`] - angleOf(k, f), tint);
    }
    const two = p.twoHands && !!look.parts.weaponN;
    let grip = null;
    for (const [arm, shoulder, side] of [['N', j.sB, 5.6], ['F', j.sA, -5.6]]) {
      const e = j[`e${arm === 'F' ? 'A' : 'B'}`], h = j[`h${arm === 'F' ? 'A' : 'B'}`];
      const from = onBody(shoulder);
      const upper = lengthOf(shoulder, e), fore = lengthOf(e, h);
      let a = p[`upper${arm}`], b = p[`fore${arm}`];
      let elbow = along(from, a, upper), yaw = 0, shift = 0;
      if (two && arm === 'F' && grip) {
        const across = 1.2 - side; // from the far shoulder to the weapon, sideways
        const forward = grip[0] - from[0];
        yaw = -Math.atan2(across, Math.max(1, forward));
        [elbow, a, b] = reachFor(from, [from[0] + Math.hypot(forward, across), grip[1]], upper, fore);
      }
      const hand = along(elbow, b, fore);
      if (two && arm === 'N') {
        const across = side - 1.2, forward = Math.max(1, hand[0] - from[0]);
        yaw = Math.atan2(across, forward);
        shift = -4;
        const shown = from[0] + forward;
        grip = [shown + Math.cos(p.hold) * 6, hand[1] + Math.sin(p.hold) * 6];
      }
      placeArm(look, `upper${arm}`, shoulder, from, a - angleOf(shoulder, e), tint, from, side, yaw);
      placeArm(look, `fore${arm}`, e, elbow, b - angleOf(e, h), tint, from, side, yaw);
      const axis = look.axis?.[`weapon${arm}`];
      place(look, `weapon${arm}`, h, hand, axis == null ? 0 : p.hold - (axis || j.wang), tint, shift);
      if (arm === 'F' && look.shieldMid) {
        // strapped to the far arm, whatever place the sprite drew it at
        place(look, 'shield', look.shieldMid, [hand[0] + 1, hand[1]], 0, tint, -4 - look.shieldMid[2]);
      }
    }
  }
  const flashColor = new THREE.Color(2.2, .5, .4);

  function horse(u, s, face, color) {
    const coat = (u.id || 0) % 6;
    let h = horses.get(coat);
    if (!h) horses.set(coat, h = { parts: horseParts(coat), batches: new Map() });
    add(batch(h.batches, 'body', h.parts.body),
      matrix.multiplyMatrices(root, tmp.makeTranslation(0, Math.abs(Math.sin(s.step)) * 1.6 * s.gait, 0)), color);
    for (const [x, z, phase] of HORSE_LEGS) {
      local.makeRotationZ(Math.sin(s.step + phase * Math.PI * 2) * .7 * s.gait);
      local.setPosition(x, 13.6 + Math.abs(Math.sin(s.step)) * 1.6 * s.gait, z);
      add(batch(h.batches, 'leg', h.parts.leg), matrix.multiplyMatrices(root, local), color);
    }
  }

  const rideable = u => !!u.T?.mount && !/eleph|mammoth|rex|raptor|trike|dino/i.test(`${u.T.mount} ${u.T.beast || ''} ${u.T.name}`);

  function lookKey(u) {
    const p = u.pal || {};
    return `${u.T?.name}|${u.team}|${u.weapon}|${u.missile}|${p.torso}|${p.cloth}|${u.sev?.hd ? 1 : 0}`;
  }

  const light = new THREE.Color();

  // called by the game for every man it is about to show as a sprite; true = we show him instead
  window.__smm3d = function (u, x, y, z, size, r, g, b) {
    const own = u === hidden;
    if (!eye || !(u instanceof M.Bb) || u.T?.vehicle || u.fly || (u.T?.mount && !rideable(u))) return own;
    const dx = x - eye.x, dz = z - eye.z;
    if (dx * dx + dz * dz > RANGE * RANGE) return own;
    begin();
    const mounted = !!u.T.mount;
    const look = lookKey(u);
    const k = dx * dx + dz * dz < DETAIL * DETAIL ? 2 : 1;
    let entry = looks.get(`${look}|${k}`);
    if (!entry && !wanted.has(u) && wanted.size < 64 && u.alive && !u.down) {
      wanted.set(u, { key: `${look}|${k}`, k, asked: frame });
      u.dirty = true;
      u.frozen = false; // corpses are not redrawn any more unless asked
    }
    if (!entry?.parts) entry = looks.get(`${look}|${3 - k}`);
    if (!entry?.parts && !own) return false;
    if (entry) entry.used = frame;
    light.setRGB(r, g, b);
    if (own && !mounted) return true;
    stand(u, entry, x, y, z, size, light, mounted, own, dx * dx + dz * dz > WHOLE * WHOLE);
    return true;
  };

  // the first man of a frame starts it; the scene's render finishes it
  function begin() {
    if (dirty) return;
    dirty = true;
    frame++;
    const now = performance.now();
    dt = Math.min(.05, (now - clock) / 1000);
    clock = now;
    for (const b of allBatches()) b.n = 0;
  }

  function* allBatches() {
    for (const look of looks.values()) yield* look.batches.values();
    for (const h of horses.values()) yield* h.batches.values();
  }

  function flush() {
    if (!dirty) return;
    dirty = false;
    // men the game has not redrawn (off screen) must not block the queue
    for (const [u, want] of wanted) if (frame - want.asked > 20) wanted.delete(u);
    const sun = api.light;
    material.color.setRGB(Math.min(1.2, sun.x), Math.min(1.2, sun.y), Math.min(1.2, sun.z));
    for (const b of allBatches()) {
      b.mesh.count = b.n;
      b.mesh.visible = b.n > 0;
      b.mesh.instanceMatrix.needsUpdate = true;
      if (b.mesh.instanceColor) b.mesh.instanceColor.needsUpdate = true;
    }
    if (looks.size > MAX_LOOKS) prune();
  }

  function prune() {
    const old = [...looks].sort((a, b) => a[1].used - b[1].used).slice(0, looks.size - MAX_LOOKS + 40);
    for (const [key, look] of old) {
      for (const b of look.batches.values()) {
        api.scene.remove(b.mesh);
        b.mesh.dispose();
      }
      for (const geometry of Object.values(look.parts || {})) geometry.dispose();
      look.whole?.dispose();
      looks.delete(key);
    }
  }

  function hookScene() {
    const scene = api.scene;
    if (scene === hookedScene) return;
    hookedScene = scene;
    const before = scene.onBeforeRender;
    scene.onBeforeRender = function (...args) {
      before.apply(this, args);
      flush();
    };
  }

  window.__smm3dStats = () => ({
    looks: looks.size,
    built: [...looks.values()].filter(l => l.parts).length,
    men: Math.max(0, ...[...looks.values()].map(l => (l.batches.get('body')?.n || 0) + (l.batches.get('whole')?.n || 0))),
    horses: [...horses.values()].reduce((n, h) => n + (h.batches.get('body')?.n || 0), 0),
  });

  return {
    eyeLevel: () => eyeLevel,
    // camera: where to measure from, or null to leave the game's sprites alone
    // own: the man whose eyes we look through, never drawn
    update(camera, own) {
      hidden = own;
      if (camera) {
        hookScene();
        eye = camera.position;
      } else if (eye) {
        eye = null;
        dirty = false;
        wanted.clear();
        for (const b of allBatches()) {
          b.n = 0;
          b.mesh.visible = false;
        }
      }
    },
  };
}
