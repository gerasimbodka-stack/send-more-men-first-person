// Hands and weapon in first person: real 3D boxes in their own small canvas, drawn coarse to match the game.
import * as THREE from 'three';

export function weaponKind(u, ranged) {
  const known = u.rng && ['flintlock', 'baker', 'crossbow', 'longbow', 'bow']
    .find(key => ranged[key] === u.rng);
  const inHand = [known, u.rng?.name, u.rng?.sound, u.missile].filter(Boolean).join(' ');
  const keys = (inHand || u.T?.ranged || '').toLowerCase();
  const melee = u.weapon || '';
  if (u.rng && !u.wsM && u.canShoot?.()) {
    if (/pistol|flintlock|revolver/.test(keys)) return 'pistol';
    if (/rifle|baker|carbine|dmr|sniper/.test(keys)) return 'rifle';
    if (/crossbow/.test(keys)) return 'crossbow';
    if (/bow/.test(keys) || u.rng.proj === 'arrow') return 'bow';
    if (u.rng.proj === 'jav') return 'spear';
    return melee === 'bayonet' ? 'bayonet' : 'musket';
  }
  if (/bayonet/.test(melee)) return 'bayonet';
  if (/spear|lance|pike|javelin|halberd/.test(melee)) return 'spear';
  if (u.shieldy?.() && (!melee || melee === 'fists')) return 'shield';
  if (/sabre|saber|palasch|scimitar/.test(melee)) return 'sabre';
  return melee && melee !== 'fists' ? 'sword' : 'unarmed';
}

const WOOD = '#6b4029', WOOD_LIGHT = '#8c5a37', STEEL = '#666f78', BLADE = '#c3cbce', BRASS = '#b8904a';
const DARK = '#2b2b2e', CUFF = '#d9cbb2', SKIN = '#c08a66', STRING = '#d8d0c0';
const FIREARMS = new Set(['bayonet', 'musket', 'rifle', 'pistol']);

const limit = (x, a, b) => Math.min(b, Math.max(a, x));
const ease = t => { t = limit(t, 0, 1); return t * t * (3 - 2 * t); };
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// the same little cubes the 3D soldiers are made of
const UNIT = .0085;
const shapes = new Map();
const material = new THREE.MeshBasicMaterial({ vertexColors: true });
const FACES = [[0, 1, .86], [0, -1, .7], [1, 1, 1.08], [1, -1, .55], [2, 1, .95], [2, -1, .76]];

function voxels(w, h, d, color, round) {
  const n = [w, h, d].map(v => Math.max(1, Math.round(v / UNIT)));
  const step = [w / n[0], h / n[1], d / n[2]];
  const inside = p => {
    if (p.some((v, i) => v < 0 || v >= n[i])) return false;
    if (!round || n[0] < 3 || n[1] < 3) return true;
    const x = (p[0] + .5) / n[0] * 2 - 1, y = (p[1] + .5) / n[1] * 2 - 1;
    return x * x * x * x + y * y * y * y <= 1.02 && x * x + y * y <= 1.45;
  };
  const base = new THREE.Color(color);
  const pos = [], col = [];
  for (let i = 0; i < n[0]; i++) for (let j = 0; j < n[1]; j++) for (let k = 0; k < n[2]; k++) {
    const at = [i, j, k];
    if (!inside(at)) continue;
    const grain = .96 + ((i * 7 + j * 13 + k * 5) % 4) * .027;
    for (const [axis, sign, light] of FACES) {
      const next = [...at];
      next[axis] += sign;
      if (inside(next)) continue;
      const u = (axis + 1) % 3, t = (axis + 2) % 3;
      const corner = (du, dt) => {
        const p = [...at];
        p[axis] += sign > 0 ? 1 : 0;
        p[u] += du;
        p[t] += dt;
        return p.map((v, a) => (v - n[a] / 2) * step[a]);
      };
      const q = [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)];
      for (const c of sign > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) {
        pos.push(...q[c]);
        col.push(base.r * light * grain, base.g * light * grain, base.b * light * grain);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return geo;
}

function box(parent, w, h, d, color, x = 0, y = 0, z = 0, round = false) {
  const id = `${w},${h},${d},${color},${round}`;
  let geo = shapes.get(id);
  if (!geo) shapes.set(id, geo = voxels(w, h, d, color, round));
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

// forearm from an elbow (off screen) to the hand
function arm(parent, hand, elbow, sleeve) {
  const g = new THREE.Group();
  g.position.copy(hand);
  g.lookAt(elbow); // local +z runs from the hand towards the elbow
  const length = hand.distanceTo(elbow);
  box(g, .062, .058, length * .45, sleeve, 0, 0, length * .22 + .06, true);
  box(g, .082, .076, length * .6, sleeve, 0, 0, length * .7 + .05, true);
  box(g, .07, .066, .024, CUFF, 0, 0, .062, true);
  box(g, .042, .036, .032, SKIN, 0, 0, .037, true);                       // wrist
  box(g, .058, .046, .05, SKIN, 0, 0, .002, true);                        // palm
  for (let i = 0; i < 4; i++) box(g, .013, .03, .02, SKIN, -.021 + i * .014, -.028, -.016 + (i % 3 ? 0 : .004), true);
  box(g, .018, .018, .042, SKIN, -.032, .014, -.008, true);               // thumb
  parent.add(g);
  return g;
}

// smooth-bore of the line: wood to the muzzle, brass bands, a flint cock and no sights to speak of
function musket(g, kind) {
  box(g, .05, .1, .2, WOOD, 0, -.055, .17);                        // butt
  box(g, .04, .055, .12, WOOD, 0, -.014, .04);                     // wrist
  box(g, .046, .05, .68, WOOD_LIGHT, 0, -.008, -.34);              // full stock
  box(g, .024, .024, .72, STEEL, 0, .028, -.42);                   // round barrel
  box(g, .006, .006, .66, STEEL, 0, -.036, -.4);                   // ramrod
  for (const z of [-.14, -.4, -.64]) box(g, .054, .066, .022, BRASS, 0, .004, z, true);
  box(g, .012, .022, .012, DARK, .03, .034, -.015);                // cock
  box(g, .02, .014, .03, STEEL, .032, .03, -.045);                 // pan and frizzen
  box(g, .012, .012, .08, BRASS, 0, -.055, -.015);                 // trigger guard
  box(g, .008, .012, .012, BRASS, 0, .046, -.75);                  // front stud
  if (kind === 'bayonet') {
    box(g, .034, .034, .05, STEEL, .012, .028, -.77);              // socket
    box(g, .012, .018, .36, BLADE, .034, .028, -.95);
  }
  return { muzzle: -.8, support: V(0, -.03, -.3), sight: .052 };
}

// every weapon points to -z and is held at the origin
function gun(g, kind, automatic) {
  if (kind === 'musket' || kind === 'bayonet') return musket(g, kind);
  if (kind === 'pistol') {
    box(g, .04, .095, .05, WOOD, 0, -.035, .015);
    box(g, .042, .05, .2, STEEL, 0, .025, -.07);
    box(g, .026, .026, .06, DARK, 0, .03, -.19);
    box(g, .01, .02, .012, DARK, 0, .058, -.155);
    return { muzzle: -.23, support: null, sight: .065 };
  }
  const long = kind === 'rifle' ? .56 : .66;
  const body = automatic ? DARK : WOOD;
  box(g, .05, .09, .2, body, 0, -.045, .16);                       // butt
  box(g, .042, .06, .12, body, 0, -.012, .04);                     // wrist
  box(g, .052, .062, .2, automatic ? STEEL : WOOD_LIGHT, 0, 0, -.08);
  box(g, .044, .044, long - .18, body, 0, -.004, -.18 - (long - .18) / 2);
  box(g, .024, .024, long, STEEL, 0, .03, -.12 - long / 2);        // barrel
  box(g, .008, .026, .012, DARK, 0, .053, -.1 - long);             // front sight
  box(g, .006, .018, .012, DARK, -.014, .047, -.02);               // rear sight
  box(g, .006, .018, .012, DARK, .014, .047, -.02);
  box(g, .012, .012, .07, BRASS, 0, -.052, -.015);                 // trigger guard
  if (automatic) box(g, .035, .13, .06, DARK, 0, -.085, -.11);
  else for (const z of [-.3, -.48]) box(g, .056, .056, .018, BRASS, 0, .004, z * long / .66);
  if (kind === 'bayonet') {
    box(g, .034, .034, .04, STEEL, 0, .028, -.12 - long);
    box(g, .014, .03, .24, BLADE, .03, .028, -.24 - long);
  }
  return { muzzle: -.14 - long, support: V(0, -.03, -.3), sight: .062 };
}

// Guns that are nothing like a rifle get their own shape, told apart by the game's weapon name.
export function gunStyle(u) {
  if (u.mgTeam || u.emplG) return 'mg';
  if (!u.rng) return null;
  const name = `${u.missile || ''} ${u.rng.sound || ''}`.toLowerCase();
  if (/mg|maxim|vickers|m2hb|pkm|dp28|bren|lewi|m60|m249|dshk|rpk|hotchkiss|chauchat|hcoax|coax/.test(name)) return 'mg';
  if (/ppsh|mp40|thompson|sten|mp18|uzi/.test(name)) return 'smg';
  if (/plasma|laser|ray|pulse|beam|gauss|rail|acid|gcoil|magbolt|phase/.test(name)) return 'energy';
  if (/stg|m16|m14|\bm4|\bak|sks|famas|g36|tavor|l85|qbz|carbine/.test(name)) return 'assault';
  return null;
}

function special(g, style) {
  const OLIVE = '#4d5335', GLOW = '#59e0e8';
  if (style === 'mg') {
    box(g, .075, .085, .26, DARK, 0, -.01, -.02);                   // receiver
    box(g, .058, .09, .14, WOOD, 0, -.04, .18);                     // butt
    box(g, .058, .058, .3, STEEL, 0, .012, -.3, true);              // cooling jacket
    for (const z of [-.2, -.28, -.36]) box(g, .064, .064, .014, DARK, 0, .012, z, true);
    box(g, .026, .026, .12, DARK, 0, .012, -.5);                    // muzzle
    box(g, .08, .09, .1, OLIVE, -.085, -.05, -.05);                 // ammunition box
    box(g, .07, .012, .025, BRASS, -.05, .034, -.04);               // belt
    for (const x of [-.035, .035]) box(g, .012, .11, .012, DARK, x, -.06, -.42); // bipod
    box(g, .01, .03, .012, DARK, 0, .058, -.43);
    for (const x of [-.014, .014]) box(g, .006, .022, .012, DARK, x, .048, .02);
    return { muzzle: -.58, support: V(0, -.03, -.25), sight: .06 };
  }
  if (style === 'energy') {
    box(g, .07, .09, .3, DARK, 0, -.005, -.05);
    box(g, .055, .08, .14, STEEL, 0, -.04, .17);
    box(g, .048, .048, .26, STEEL, 0, .008, -.32, true);
    for (const z of [-.25, -.32, -.39]) box(g, .062, .062, .016, GLOW, 0, .008, z, true);
    box(g, .076, .018, .16, GLOW, 0, .014, -.04);
    box(g, .035, .09, .05, DARK, 0, -.075, -.1);
    for (const x of [-.014, .014]) box(g, .006, .02, .012, DARK, x, .048, 0);
    return { muzzle: -.47, support: V(0, -.03, -.24), sight: .058 };
  }
  const smg = style === 'smg';
  box(g, .048, .09, .17, smg ? WOOD : DARK, 0, -.045, .15);         // butt
  box(g, .052, .068, .24, DARK, 0, 0, -.06);                        // receiver
  box(g, .05, .05, smg ? .13 : .2, smg ? STEEL : OLIVE, 0, 0, smg ? -.24 : -.28);
  box(g, .022, .022, smg ? .09 : .18, STEEL, 0, .012, smg ? -.35 : -.46);
  if (smg) box(g, .12, .12, .045, DARK, 0, -.085, -.11, true);      // drum
  else for (let i = 0; i < 3; i++) box(g, .034, .05, .055, DARK, 0, -.055 - i * .04, -.1 - i * .014); // curved magazine
  const front = smg ? -.37 : -.52;
  box(g, .008, .032, .012, DARK, 0, .05, front + .03);
  for (const x of [-.014, .014]) box(g, .006, .02, .012, DARK, x, .046, .01);
  return { muzzle: front - .03, support: V(0, -.03, smg ? -.22 : -.26), sight: .058 };
}

function build(kind, look) {
  const g = new THREE.Group();   // moves with the weapon
  const rest = { hands: [], shield: null };
  let info = { muzzle: 0, support: null, sight: 0 };
  if (look.style) info = special(g, look.style);
  else if (FIREARMS.has(kind)) info = gun(g, kind, look.automatic);
  else if (kind === 'spear') {
    box(g, .028, .028, 1.5, WOOD_LIGHT, 0, 0, -.3);
    box(g, .05, .012, .14, BLADE, 0, 0, -1.11);
    box(g, .026, .01, .08, BLADE, 0, 0, -1.21);
    box(g, .038, .038, .04, STEEL, 0, 0, -1.03);
    info.support = V(0, 0, -.32);
  } else if (kind === 'sword' || kind === 'sabre') {
    box(g, .03, .14, .032, DARK, 0, 0, 0);
    box(g, .04, .03, .04, BRASS, 0, -.085, 0);
    box(g, .15, .024, .032, BRASS, 0, .08, 0);
    const curve = kind === 'sabre' ? .022 : 0;
    for (let i = 0; i < 4; i++) box(g, .04 - i * .004, .15, .009, BLADE, 0, .165 + i * .148, -curve * i * i);
  } else if (kind === 'bow') {
    for (let i = -4; i <= 4; i++) box(g, .022, .1, .024, WOOD_LIGHT, 0, i * .09, -.02 + i * i * .009);
    box(g, .004, .72, .004, STRING, 0, 0, .125);
    box(g, .008, .008, .55, WOOD, .018, .02, -.14);
    box(g, .026, .008, .06, BLADE, .018, .02, -.44);
    box(g, .006, .034, .07, CUFF, .018, .02, .11);
  } else if (kind === 'crossbow') {
    box(g, .055, .06, .46, WOOD, 0, -.01, -.06);
    for (const s of [-1, 1]) {
      box(g, .17, .024, .03, STEEL, s * .1, 0, -.25);
      box(g, .1, .022, .028, STEEL, s * .22, 0, -.21);
    }
    box(g, .46, .004, .004, STRING, 0, .02, -.16);
    box(g, .008, .008, .24, BLADE, 0, .03, -.19);
    info.support = V(0, -.03, -.17);
    info.sight = .045;
  }
  if (kind === 'shield' || look.shield) {
    const s = new THREE.Group();
    box(s, .31, .33, .02, BRASS, 0, 0, -.008, true);      // rim
    box(s, .27, .29, .03, WOOD, 0, 0, .006, true);        // board
    for (const x of [-.06, .06]) box(s, .012, .27, .034, WOOD_LIGHT, x, 0, .007);
    box(s, .085, .085, .06, STEEL, 0, 0, .016, true);     // boss
    arm(s, V(.02, -.04, -.06), V(-.2, -.45, .2), look.sleeve);
    rest.shield = s;
  }
  return { group: g, info, rest };
}

export function createViewmodel(ranged) {
  const canvas = document.createElement('canvas');
  canvas.id = 'smm-fps-viewmodel';
  canvas.setAttribute('aria-hidden', 'true');
  // drawn coarse, with a dark outline round the silhouette like the game's sprites
  canvas.style.cssText = 'left:0;top:0;width:100%;height:100%;' +
    'filter:drop-shadow(3px 0 0 #17110e) drop-shadow(-3px 0 0 #17110e) drop-shadow(0 -3px 0 #17110e)';
  let renderer = null;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, .02, 5);
  let model = null, modelKey = '', hands = null, flash = null;
  let last = 0, stride = 0, gait = 0, width = 0, height = 0;

  function rebuild(kind, look) {
    scene.clear();
    model = build(kind, look);
    scene.add(model.group);
    if (model.rest.shield) scene.add(model.rest.shield);
    hands = new THREE.Group();
    scene.add(hands);
    flash = new THREE.Group();
    for (const [w, h, c] of [[.16, .03, '#ffb347'], [.03, .16, '#ffb347'], [.07, .07, '#fff2b0']]) {
      box(flash, w, h, .02, c);
    }
    scene.add(flash);
  }

  return {
    canvas,
    reset() { last = stride = gait = 0; modelKey = ''; },
    render(u, now, shotTime, ads = 0) {
      canvas.style.display = u ? 'block' : 'none';
      if (!u) return;
      renderer ||= new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false });
      if (width !== innerWidth || height !== innerHeight) {
        width = innerWidth;
        height = innerHeight;
        renderer.setSize(Math.round(width / 3), Math.round(height / 3), false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
      }

      const style = gunStyle(u);
      const kind = style ? 'rifle' : weaponKind(u, ranged);
      const uniform = u.pal?.coat || u.pal?.sleeve || u.pal?.torso;
      const look = {
        sleeve: typeof uniform === 'string' && uniform[0] === '#' ? uniform : '#4a5066',
        shield: !!u.shieldy?.(),
        // 'free' only means aimed by hand (a Garand has it too): automatic is what fires fast
        automatic: !!u.rng?.free && (u.rng.rate <= .2 || u.rng.burst?.[1] >= 5),
        style,
      };
      const key = `${kind}|${look.sleeve}|${look.shield}|${look.automatic}|${style}`;
      if (key !== modelKey) { modelKey = key; rebuild(kind, look); }

      const speed = Math.hypot(u.vx3 || 0, u.vz3 || 0);
      const dt = last ? Math.min((now - last) / 1000, .05) : 0;
      last = now;
      gait += (limit(speed / 5.2, 0, 1) - gait) * (1 - Math.exp(-12 * dt));
      stride += dt * (5.5 + speed * 1.25);
      const t = now / 1000;
      const isGun = FIREARMS.has(kind);
      const shotAge = (now - shotTime) / 1000;
      const kick = shotAge < .35 ? Math.exp(-shotAge * 14) : 0;
      const reload = u.rng && u.reload > 0 && u.rlMax > 0 ? limit(1 - u.reload / u.rlMax, 0, 1) : null;
      const dip = reload == null ? 0 : ease(reload / .15) * ease((1 - reload) / .18);
      const act = u.state === 'act' && u.act && !u.act.A?.missile ? u.act : null;
      const phase = act ? limit(u.st / Math.max(.1, act.dur || u.dur || .6), 0, 1) : 0;
      // the game's own timing: pull back, hit, recover
      let windup = 0, strike = 0;
      if (act) {
        const wind = act.wind || .25, hit = act.act || .12, back = act.rec || .3;
        if (u.st < wind) windup = ease(u.st / wind);
        else if (u.st < wind + hit) { const k = ease((u.st - wind) / hit); windup = 1 - k; strike = k; }
        else strike = 1 - ease((u.st - wind - hit) / back);
      }

      const bobX = Math.sin(stride) * .012 * gait * (1 - .8 * ads);
      const bobY = (-Math.abs(Math.cos(stride)) * .014 * gait + Math.sin(t * 1.9) * .003) * (1 - .8 * ads);
      const g = model.group;
      let pos, rot;
      if (isGun || kind === 'crossbow') {
        const hip = kind === 'pistol' ? V(.12, -.105, -.42) : V(.13, -.125, -.4);
        const sights = V(0, -model.info.sight, kind === 'pistol' ? -.36 : -.46);
        pos = hip.lerp(sights, ads);
        rot = V(.02 * (1 - ads), .06 * (1 - ads), -.05 * (1 - ads));
        const stab = kind === 'bayonet' || act;
        pos.z += kick * .1 - (stab ? strike * .42 - windup * .2 : 0);
        if (stab) { pos.x -= strike * .08; pos.y += strike * .05; }
        rot.x += kick * (kind === 'pistol' ? .5 : .2) + dip * .55;
        rot.y += dip * .45;
        rot.z += dip * .6;
        pos.y -= dip * .06;
      } else if (kind === 'bow') {
        pos = V(-.19, -.15, -.82).lerp(V(-.07, -.05, -.74), ads);
        rot = V(0, 0, -.28 * (1 - ads));
        pos.z += kick * .06;
        pos.y -= dip * .16;
      } else if (kind === 'spear') {
        pos = V(.17, -.15, -.36);
        rot = V(.11, .14, 0);
        pos.z += windup * .28 - strike * .72;
        pos.x += windup * .05 - strike * .16;
        pos.y += strike * .08;
        rot.x -= strike * .07;
      } else if (kind === 'sword' || kind === 'sabre') {
        pos = V(.22, -.17, -.48);
        rot = V(-.35, -.15, -.22);
        // raise over the right shoulder, then cut across to the lower left
        rot.z += -windup * .8 + strike * 1.9;
        rot.x += windup * .8 - strike * 1.4;
        pos.x += windup * .1 - strike * .42;
        pos.y += windup * .14 - strike * .08;
        pos.z -= strike * .2;
      } else {
        pos = V(.16, -.19, -.4);
        rot = V(0, 0, 0);
        pos.z -= strike * .22;
        pos.x -= strike * .1;
      }
      pos.x += bobX;
      pos.y += bobY;
      if (u.mgTeam && !u.mgSet) { pos.y -= .07; rot.x -= .3; rot.y += .25; }
      g.position.copy(pos);
      g.rotation.set(rot.x, rot.y, rot.z);
      g.updateMatrix();

      // hands follow the weapon, elbows stay below the screen
      for (const child of [...hands.children]) hands.remove(child);
      const at = v => v.applyMatrix4(g.matrix);
      if (kind === 'unarmed') {
        arm(hands, pos.clone(), V(.3, -.55, -.05), look.sleeve);
        arm(hands, V(-.16 + bobX, -.2 + bobY + strike * .03, -.42 - windup * .15), V(-.3, -.55, -.05), look.sleeve);
      } else if (kind === 'bow') {
        arm(hands, at(V(0, 0, 0)), V(-.52, -.5, -.3), look.sleeve);
        arm(hands, at(V(.018, .02, .12 + dip * .1)), V(.55, -.34, -.1), look.sleeve);
      } else if (kind !== 'shield') {
        arm(hands, at(V(0, -.02, .01)), V(.3, -.52, .06), look.sleeve);
        const support = model.info.support;
        if (support && !look.shield) {
          const s = support.clone();
          if (reload != null) s.lerp(V(.02, .06, -.04 + Math.sin(reload * Math.PI * 6) * .06), dip);
          arm(hands, at(s), V(-.28, -.5, -.02), look.sleeve);
        }
      }
      const shield = model.rest.shield;
      if (shield) {
        const up = u.guardT > 0 ? 1 : 0;
        shield.position.set(-.33 + up * .2 + bobX, -.19 + up * .09 + bobY, -.55 - strike * .05);
        shield.rotation.set(0, .45 - up * .35, .1);
      }
      flash.visible = isGun && shotAge >= 0 && shotAge < .06;
      if (flash.visible) {
        flash.position.copy(at(V(0, .03, model.info.muzzle)));
        flash.rotation.z = shotTime % 6;
      }
      renderer.render(scene, camera);
    },
  };
}
