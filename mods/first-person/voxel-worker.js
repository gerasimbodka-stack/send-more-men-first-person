// Builds a jointed 3D soldier out of the 2D shapes the game draws him with. Runs off the main thread.
// He comes out as separate parts (body, thighs, shins, arms, weapon, shield) so he can be animated.
// Input coordinates are cell pixels of the side view; output is in the same pixels,
// x forward from the cell centre, y up from the ground, z to the soldier's side.
let K = 2; // voxels per game pixel; 1 for men far away

const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const hex = c => {
  if (typeof c !== 'string' || c[0] !== '#') return null;
  if (c.length === 4) return '#' + [...c.slice(1)].map(x => x + x).join('');
  return c.slice(0, 7);
};
const shade = (c, f) => '#' + rgb(c)
  .map(v => Math.max(0, Math.min(255, Math.round(v * f))).toString(16).padStart(2, '0')).join('');
const skinLike = c => {
  const [r, g, b] = rgb(c);
  return r > 150 && r > g + 25 && g > b + 10 && g > 90;
};

// one captured primitive [group, type, x1|x, y1|y, x2|w, y2|h, width, colour] -> pixels
function pixels(o) {
  const [, type, a, b, c, d, w] = o;
  const out = [];
  if (type === 1) {
    for (let x = 0; x < Math.max(1, Math.round(c)); x++) {
      for (let y = 0; y < Math.max(1, Math.round(d)); y++) out.push([Math.round(a) + x, Math.round(b) + y]);
    }
  } else {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(c - a), Math.abs(d - b))));
    const r = Math.max(1, Math.round(w));
    for (let i = 0; i <= n; i++) {
      const x = Math.round(a + (c - a) * i / n - r / 2);
      const y = Math.round(b + (d - b) * i / n - r / 2);
      for (let p = 0; p < r; p++) for (let q = 0; q < r; q++) out.push([x + p, y + q]);
    }
  }
  return out;
}

const key = (x, y, z) => ((x + 256) * 512 + (y + 256)) * 512 + (z + 256);

function voxels(job) {
  const { ops, cx, zh, dir, body } = job;
  const parts = new Map(); // name -> voxels
  let V;
  const use = name => {
    V = parts.get(name);
    if (!V) parts.set(name, V = new Map());
  };
  use('body');
  const put = (x, y, z, c) => {
    x = Math.round(x); y = Math.round(y); z = Math.round(z);
    if (Math.abs(x) > 250 || Math.abs(y) > 250 || Math.abs(z) > 250) return;
    V.set(key(x, y, z), [x, y, z, c]);
  };
  const get = (x, y, z) => V.get(key(x, y, z));
  const X = x => (x - cx) * dir * K;
  const Y = y => (zh - y) * K;

  function capsule(x0, y0, x1, y1, z, r, col) {
    const dx = x1 - x0, dy = y1 - y0, L = dx * dx + dy * dy || 1;
    for (let x = Math.floor(Math.min(x0, x1) - r); x <= Math.max(x0, x1) + r; x++) {
      for (let y = Math.floor(Math.min(y0, y1) - r); y <= Math.max(y0, y1) + r; y++) {
        const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / L));
        const d = Math.hypot(x - x0 - dx * t, y - y0 - dy * t);
        if (d > r) continue;
        const h = Math.sqrt(r * r - d * d);
        for (let k = Math.floor(-h); k <= h; k++) put(x, y, z + k, typeof col === 'function' ? col(x, y) : col);
      }
    }
  }

  // ops: [layer 0 far | 1 body | 2 near, group, type, a, b, c, d, width, colour]
  const list = [];
  for (const o of ops) {
    const col = hex(o[8]);
    if (col) list.push({ layer: o[0], g: o[1], p: [o[1], o[2], o[3], o[4], o[5], o[6], o[7]], col });
  }
  let torso = list.find(o => o.layer === 1 && o.g === '' && o.p[1] === 0 && o.p[6] >= 5);
  if (!torso) {
    // some uniforms draw the body in thin strips: take its shape from the skeleton instead.
    // Beasts and machines have no human legs and head, their sprite stays.
    if (!list.some(o => o.g === 'legN') || !list.some(o => o.g === 'head')) return null;
    const area = new Map();
    for (const o of list) {
      if (o.layer === 1 && o.g === '') area.set(o.col, (area.get(o.col) || 0) + pixels(o.p).length);
    }
    const col = [...area].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (!col) return null;
    torso = { col, p: [null, 0, ...job.joints.hip, ...job.joints.chest, 7] };
  }

  const base = torso.col, dark = shade(base, .62), light = shade(base, 1.25);
  const [, , ax, ay, bx, by] = torso.p;
  const hx0 = X(ax), hy0 = Y(ay), hx1 = X(bx), hy1 = Y(by);
  const footY = Math.min(Y(job.joints.fF[1]), Y(job.joints.fN[1]));

  // which bone a primitive belongs to: the arms are drawn exactly between the rig's joints
  const j = job.joints;
  const near = (x, y, p) => Math.hypot(x - p[0], y - p[1]);
  const toSegment = (x, y, p, q) => {
    const dx = q[0] - p[0], dy = q[1] - p[1], L = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / L));
    return Math.hypot(x - p[0] - dx * t, y - p[1] - dy * t);
  };
  const BONES = [['upperF', j.sA, j.eA], ['foreF', j.eA, j.hA], ['upperN', j.sB, j.eB], ['foreN', j.eB, j.hB]];
  const boneOf = (layer, g, p) => {
    const [, type, a, b, c, d] = p;
    const mx = type === 0 ? (a + c) / 2 : a + c / 2, my = type === 0 ? (b + d) / 2 : b + d / 2;
    if (g === 'legF' || g === 'legN') {
      const [hip, knee, foot] = [j.hip, g === 'legF' ? j.kF : j.kN, g === 'legF' ? j.fF : j.fN];
      return (toSegment(mx, my, hip, knee) <= toSegment(mx, my, knee, foot) ? 'thigh' : 'shin') + g.slice(3);
    }
    if (type === 0) {
      if (Math.hypot(c - a, d - b) < 2 && near(mx, my, j.hB) < 2) return 'foreN';
      if (Math.hypot(c - a, d - b) < 2 && near(mx, my, j.hA) < 2) return 'foreF';
      for (const [name, p0, p1] of BONES) {
        if (near(a, b, p0) < 1.2 && near(c, d, p1) < 1.2) return name;
      }
    } else {
      if (near(mx, my, j.hB) < 2) return 'foreN';
      if (near(mx, my, j.hA) < 2) return 'foreF';
    }
    // long things near a hand are what he holds
    const ends = type === 0 ? [[a, b], [c, d]] : [[mx, my]];
    const reach = hand => Math.min(toSegment(hand[0], hand[1], ends[0], ends[ends.length - 1]));
    if (layer !== 1) {
      if (reach(j.hB) < 4) return 'weaponN';
      if (reach(j.hA) < 4) return 'weaponF';
    }
    return 'body';
  };
  
  // long weapons reach far from the hand: whatever touches a weapon belongs to it too
  const bones = new Map();
  const ends = p => (p[1] === 0 ? [[p[2], p[3]], [p[4], p[5]]]
    : [[p[2], p[3] + p[5] / 2], [p[2] + p[4], p[3] + p[5] / 2]]);
  for (const item of list) {
    if (item.g !== 'head' && item.g !== 'shield' && item.p !== torso.p) bones.set(item, boneOf(item.layer, item.g, item.p));
  }
  for (let pass = 0; pass < 4; pass++) {
    for (const [item, bone] of bones) {
      if (bone !== 'body' || item.layer === 1) continue;
      for (const [other, held] of bones) {
        if (!held.startsWith('weapon') || other.layer !== item.layer) continue;
        const [p, q] = ends(other.p);
        if (ends(item.p).some(([x, y]) => toSegment(x, y, p, q) < 1.5)) {
          bones.set(item, held);
          break;
        }
      }
    }
  }

  // limbs first, torso over them
  for (const item of list) {
    const { layer, g, p, col } = item;
    if (g === 'head' || g === 'shield' || p === torso.p) continue;
    const [, type, a, b, c, d, w] = p;
    const leg = g === 'legF' || g === 'legN';
    if (!leg && layer === 1) continue;
    const bone = bones.get(item);
    use(bone);
    const quiver = layer === 0 && (col === '#5a3f26' || col === '#e6e0cc'); // worn on the back, not at the side
    const side = bone.endsWith('F') ? -1 : bone.endsWith('N') ? 1 : 0;
    const z = (quiver ? -1.5 : leg ? side * 2.3 : bone.startsWith('weapon') ? side * 5.2 : side * 5.6) * K;
    if (type === 0) {
      const thin = w <= 1;
      const boot = leg && bone.startsWith('shin');
      capsule(X(a), Y(b), X(c), Y(d), z, Math.max(.7, w * (leg ? .52 : .5)) * K, leg && !thin
        ? (x, y) => (boot && y < footY + 4 * K ? '#5a3d26' : shade(col, 1.25))
        : col);
    } else {
      const r = Math.max(c, d) / 2 * K * (layer === 1 ? 1 : 1.05);
      capsule(X(a + c / 2), Y(b + d / 2), X(a + c / 2), Y(b + d / 2), z, Math.max(r, 1.4), col);
    }
  }
  use('body');

  // torso: oval in section around the hip-chest axis, so it also works for a fallen man
  const len = Math.hypot(hx1 - hx0, hy1 - hy0) || 1;
  const ux = (hx1 - hx0) / len, uy = (hy1 - hy0) / len;
  const fx = uy >= 0 ? uy : -uy, fy = uy >= 0 ? -ux : ux;
  const reach = 8 * K + len;
  for (let x = Math.floor(Math.min(hx0, hx1) - reach); x <= Math.max(hx0, hx1) + reach; x++) {
    for (let y = Math.floor(Math.min(hy0, hy1) - reach); y <= Math.max(hy0, hy1) + reach; y++) {
      const along = (x - hx0) * ux + (y - hy0) * uy;
      if (along < -2 * K || along > len + 1.5 * K) continue;
      const t = along / len, s = Math.max(0, Math.min(1, t));
      const f = (x - hx0) * fx + (y - hy0) * fy;
      let rx = (3.1 + .6 * s) * K, rz = (3.7 + 1.3 * s) * K;
      if (t > 1) { rz *= .8; rx *= .85; }
      if (t < 0) { rx *= 1.08; rz *= 1.04; }
      if (Math.abs(f) > rx) continue;
      const front = f > 0;
      for (let z = Math.floor(-rz); z <= rz; z++) {
        if ((f / rx) ** 2 + (z / rz) ** 2 > 1) continue;
        let c = base;
        if (t < 0) c = shade(base, .78);
        if (t < -.12 && along < -1.5 * K) c = light;
        if (t > 0 && Math.abs(z / K - (s * 7 - 3.5) * (front ? 1 : -1)) < .8) c = '#3b2314'; // strap
        if (t >= 0 && t < .17) c = front && Math.abs(z) <= 2.6 ? '#e0b53c' : '#241710';       // belt
        if (t > .93) c = dark;                                                               // collar
        put(x, y, z, c);
      }
    }
  }
  for (const side of [-1, 1]) {
    capsule(hx1 - ux * 1.5 * K, hy1 - uy * 1.5 * K, hx1 - ux * 1.5 * K, hy1 - uy * 1.5 * K,
      side * 4.6 * K, 2.1 * K, shade(base, body === 'mail' ? 1.15 : .95));
  }
  // things worn on the back or front
  for (const { layer, g, p, col } of list) {
    if (g !== '' || layer !== 1 || p === torso.p || p[1] !== 0 || p[6] < 2) continue;
    const [, , a, b, c, d, w] = p;
    if (Math.abs(X(a) - hx0) > 5 * K) capsule(X(a), Y(b), X(c), Y(d), 0, w * K * .6, col);
  }

  // head and hat: every row is as deep as it is wide
  const rows = new Map();
  for (const { g, p, col } of list) {
    if (g !== 'head') continue;
    for (const [px, py] of pixels(p)) {
      if (!rows.has(py)) rows.set(py, new Map());
      rows.get(py).set(Math.round((px - cx) * dir), col);
    }
  }
  for (const [py, row] of rows) {
    const xs = [...row.keys()], lo = Math.min(...xs), hi = Math.max(...xs), n = hi - lo + 1;
    const mid = (lo + hi) / 2 * K, rx = n / 2 * K * 1.12, rz = Math.min(n / 2, 3.6) * K * 1.12;
    for (let k = 0; k < K; k++) {
      const y = (zh - py) * K - k;
      for (let x = Math.floor(mid - rx); x <= mid + rx; x++) {
        for (let z = Math.floor(-rz); z <= rz; z++) {
          if (((x - mid) / (rx + .3)) ** 2 + (z / (rz + .3)) ** 2 > 1.08) continue;
          const px = Math.max(lo, Math.min(hi, Math.round(x / K)));
          put(x, y, z, row.get(px) || row.get(lo));
        }
      }
    }
  }

  // face, painted on the front surface (only for people: there has to be skin on the head)
  const headCols = list.filter(o => o.g === 'head').map(o => o.col);
  const skin = headCols.find(skinLike);
  if (skin && rows.size && K === 2) {
    const ey = Math.round(Y(job.joints.head[1]));
    const front = (y, z) => {
      for (let x = 100; x > -100; x--) if (get(x, y, z)) return x;
      return null;
    };
    const face = (y, z, c) => {
      const x = front(y, z);
      if (x !== null) put(x, y, z, c);
    };
    const bearded = headCols.some(c => { const [r, g, b] = rgb(c); return r > 120 && g > 90 && r - g < 45 && b < 100; });
    const hood = headCols.find(c => Math.max(...rgb(c)) > 40) || skin;
    for (const v of V.values()) if (v[1] >= ey - 3 * K && v[1] <= ey + K && Math.max(...rgb(v[3])) < 24) v[3] = hood;
    for (let dy = bearded ? -1 : -4; dy <= 2; dy++) {
      for (let z = -4; z <= 4; z++) if ((z / 4.4) ** 2 + ((dy + 1) / 4) ** 2 <= 1) face(ey + dy, z, skin);
    }
    const sx = Math.round(X(job.joints.head[0])) + 2;
    for (const s of [-1, 1]) {
      for (const dy of [0, 1]) {
        face(ey + dy, s * 2, '#1b120e');
        face(ey + dy, s * 3, '#d8d0c4');
        for (let z = 12; z > 2; z--) {
          if (get(sx, ey + dy, s * z)) {
            put(sx, ey + dy, s * z, '#1b120e');
            put(sx - 1, ey + dy, s * z, '#d8d0c4');
            break;
          }
        }
      }
      for (const k of [2, 3]) face(ey + 2, s * k, '#3a2416');
    }
    for (const z of [-1, 0, 1]) face(ey - 3, z, '#7a3b2c');
  }

  // shields are drawn face-on by the game: turn them to face forward
  const sh = [];
  use('shield');
  for (const { g, p, col } of list) {
    if (g === 'shield') for (const [px, py] of pixels(p)) sh.push([(px - cx) * dir, py, col]);
  }
  if (sh.length) {
    const xs = sh.map(p => p[0]), m = (Math.min(...xs) + Math.max(...xs)) / 2;
    for (const [x, py, c] of sh) {
      for (let i = 0; i < K; i++) {
        for (let j = 0; j < K; j++) {
          const off = x - m;
          for (let d = 0; d < 2; d++) {
            put(m * K + d + 2 * K - Math.round(off * off * .12), (zh - py) * K - j, off * K + i + 4 * K, d ? c : '#3b2314');
          }
        }
      }
    }
  }
  return parts;
}

// merge equal neighbouring faces into rectangles; light is baked per face direction
const FACES = [[0, 1, .86], [0, -1, .7], [1, 1, 1.08], [1, -1, .55], [2, 1, .95], [2, -1, .76]];
const linear = v => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);

function mesh(V) {
  const pos = [], col = [];
  for (const [axis, sign, light] of FACES) {
    const u = (axis + 1) % 3, w = (axis + 2) % 3;
    const slices = new Map();
    for (const v of V.values()) {
      const n = [v[0], v[1], v[2]];
      n[axis] += sign;
      if (V.has(key(n[0], n[1], n[2]))) continue;
      let slice = slices.get(v[axis]);
      if (!slice) slices.set(v[axis], slice = new Map());
      slice.set((v[u] + 256) * 512 + v[w] + 256, v[3]);
    }
    for (const [depth, slice] of slices) {
      const keys = [...slice.keys()].sort((a, b) => a - b);
      for (const k of keys) {
        const c = slice.get(k);
        if (c === undefined) continue;
        let wide = 1, tall = 1;
        while (slice.get(k + wide) === c) wide++;
        grow: for (;; tall++) {
          for (let i = 0; i < wide; i++) if (slice.get(k + tall * 512 + i) !== c) break grow;
        }
        for (let j = 0; j < tall; j++) for (let i = 0; i < wide; i++) slice.delete(k + j * 512 + i);
        const u0 = Math.floor(k / 512) - 256 - .5, w0 = k % 512 - 256 - .5;
        const corner = (du, dw) => {
          const p = [0, 0, 0];
          p[axis] = depth + sign * .5;
          p[u] = u0 + du;
          p[w] = w0 + dw;
          return p;
        };
        const q = [corner(0, 0), corner(tall, 0), corner(tall, wide), corner(0, wide)];
        const [r, g, b] = rgb(c).map(x => linear(x / 255) * light);
        for (const i of sign > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) {
          pos.push(q[i][0] / K, q[i][1] / K, q[i][2] / K);
          col.push(r, g, b);
        }
      }
    }
  }
  return { position: new Float32Array(pos), color: new Float32Array(col) };
}

function build(job) {
  K = job.k || 2;
  const parts = voxels(job);
  if (!parts) return null;
  const out = {};
  for (const [name, V] of parts) if (V.size) out[name] = mesh(V);
  return out;
}

self.onmessage = ({ data }) => {
  let out = null;
  try {
    out = build(data);
  } catch (error) {
    console.warn('[SMM-FirstPerson] soldier build', error);
  }
  if (out) {
    self.postMessage({ key: data.key, parts: out },
      Object.values(out).flatMap(p => [p.position.buffer, p.color.buffer]));
  } else self.postMessage({ key: data.key });
};
