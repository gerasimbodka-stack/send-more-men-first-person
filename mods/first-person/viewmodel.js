const W = 224;
const H = 156;
const limit = (x, a, b) => Math.min(b, Math.max(a, x));
function ease(t) {
  t = limit(t, 0, 1);
  return t * t * (3 - 2 * t);
}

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

const ink = '#19191e';
const steel = '#525c65';
const silver = '#a4b0b4';
const highlight = '#e0e5e0';
const wood = '#663c2d';
const grain = '#9b5b3b';
const brass = '#9c7545';
const gold = '#d7ae68';
const cuff = '#d9cbb2';
const skin = '#be8c68';

function polygon(c, fill, points, outline = true) {
  c.beginPath();
  c.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
  c.closePath();
  if (outline) {
    c.lineJoin = 'round';
    c.lineWidth = 2;
    c.strokeStyle = ink;
    c.stroke();
  }
  c.fillStyle = fill;
  c.fill();
}

function line(c, color, width, ...p) {
  c.beginPath();
  c.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}

function arm(c, x, y, endX, endY, left, sleeve) {
  c.save();
  c.translate(x, y);
  c.rotate(Math.atan2(endY - y, endX - x) - Math.PI / 2);
  if (left) c.scale(-1, 1);
  polygon(c, sleeve, [-10,5,9,6,24,126,-25,126]);
  polygon(c, '#ffffff21', [-9,11,-4,10,-5,80,-19,122], false);
  polygon(c, '#00000042', [4,13,9,8,24,126,11,126], false);
  polygon(c, cuff, [-10,4,10,4,11,14,-11,13]);
  line(c, brass, 2, -10,12,10,12);
  polygon(c, skin, [-9,5,-12,-3,-9,-9,-3,-12,6,-11,10,-5,8,6,1,9]);
  polygon(c, '#dcad87', [-10,-4,-7,-9,3,-10,6,-7,1,-3,-3,-2,-4,2,-8,3], false);
  line(c, '#845741', 1.25, 3,-8,4,-3,6,1,4,5);
  c.restore();
}

function firearm(c, kind, len) {
  const pistol = kind === 'pistol';
  const rifle = kind === 'rifle';
  const lock = len * (pistol ? .59 : .75);
  const end = len + (pistol ? 10 : 24);
  polygon(c, wood, [5,2,lock-12,3,lock+11,0,len+4,5,end,pistol?17:10,
    end-2,pistol?29:22,len-10,pistol?23:15,lock+2,9,42,8,6,6]);
  polygon(c, grain, [8,3,lock+2,4,end-2,pistol?16:9,end-4,pistol?20:13,lock,7,8,5], false);
  line(c, '#bb8355', 1, 12,5,lock-6,6,lock+7,8,end-7,pistol?21:13);
  line(c, '#482820', 1, lock+8,9,len+1,10,end-2,pistol?24:17);
  polygon(c, steel, [0,-4,lock+5,-5,lock+13,-3,lock+13,2,0,1]);
  line(c, silver, 1.4, 1,-3,lock+6,-3,lock+12,-1.5);
  line(c, ink, 1.5, 1,0,lock+12,.6);
  for (const t of pistol ? [.22] : rifle ? [.27,.63] : [.19,.45,.67]) {
    const x = t * len;
    polygon(c, brass, [x,-5,x+3,-5,x+4,7,x+1,7]);
    line(c, gold, 1.1, x+1,-4,x+2,6);
  }
  line(c, brass, 2, 8,7,lock-13,9);
  polygon(c, brass, [lock-3,2,lock+17,1,lock+20,4,lock+15,9,lock,8]);
  line(c, gold, 1, lock,3,lock+15,3);
  line(c, ink, 3, lock+8,4,lock+10,0,lock+11,-6,lock+6,-10);
  line(c, silver, 1, lock+9,-2,lock+10,-6,lock+6,-9);
  line(c, gold, 2, lock+2,8,lock+4,15,lock+12,16,lock+17,11);
  line(c, ink, 1.6, lock+10,9,lock+8,13);
  if (rifle) {
    line(c, ink, 3, lock-9,-4,lock-8,-8,lock-4,-8);
    polygon(c, brass, [end,10,end-1,22,end-4,21,end-3,10]);
  }
  line(c, ink, 2, 5,-4,5,-7);
  if (kind === 'bayonet') {
    polygon(c, silver, [-28,4,-5,1,7,2,10,6,-5,6]);
    line(c, highlight, 1, -23,4,-4,2,4,3);
  }
}

function blade(c, kind, len) {
  if (kind === 'spear') {
    line(c, ink, 7, 0,0,200,1);
    line(c, wood, 5, 0,0,200,1);
    line(c, grain, 1.2, 12,-1,190,0);
    polygon(c, silver, [-28,0,-13,-5,3,-5,7,-2,17,-2,17,3,7,3,3,5,-13,4]);
    polygon(c, highlight, [-27,0,-13,-4,4,-4,7,-1,-13,0], false);
    return;
  }
  const curve = kind === 'sabre' ? -12 : 0;
  polygon(c, silver, [0,curve-3,len*.31,-.5+curve*.4,len,-4,len,4,len*.34,4+curve*.5,6,curve+1]);
  line(c, highlight, 1.4, 2,curve-2,len*.32,curve*.4,len-2,-3);
  line(c, steel, 1.2, 7,curve,len*.35,2+curve*.4,len-3,1);
  line(c, ink, 7, len+1,0,len+24,1);
  line(c, steel, 2, len+3,-1,len+22,0);
  line(c, gold, 3, len-3,-9,len+2,-6,len+3,8,len+9,12,len+23,10,len+27,2);
  line(c, brass, 4, len+26,-2,len+25,4);
}

function bow(c, kind, len) {
  const crossbow = kind === 'crossbow';
  const x = crossbow ? 19 : 6;
  line(c, ink, 6, x+19,-31,x+3,-18,x,0,x+3,18,x+19,31);
  line(c, grain, 3, x+19,-31,x+3,-18,x,0,x+3,18,x+19,31);
  line(c, cuff, 1, x+19,-31,crossbow?39:len,0,x+19,31);
  if (crossbow) {
    polygon(c, wood, [13,-2,len+9,-6,len+14,1,len+8,11,13,2]);
    line(c, grain, 2, 16,-1,len+7,-3);
  }
  line(c, silver, 1.5, 2,0,len-3,0);
  polygon(c, silver, [-6,0,3,-3,3,3]);
}

function shield(c, x, y, raised, sleeve) {
  c.save();
  c.translate(x, y);
  c.rotate(.19);
  arm(c, 0, 8, 2, 100, true, sleeve);
  polygon(c, brass, [-28,-11,-20,-23,-8,-29,11,-29,25,-19,31,-5,29,13,20,26,
    5,32,-14,27,-26,16,-31,3]);
  polygon(c, '#544133', [-25,-9,-18,-20,-7,-26,10,-26,22,-17,27,-5,25,12,17,23,
    4,28,-12,24,-23,14,-27,2]);
  for (const x of [-16,-7,3,13]) line(c, grain, 1.2, x,-19,x+3,22);
  polygon(c, raised ? silver : steel, [-9,-5,-5,-11,3,-12,10,-8,13,0,8,9,1,12,-8,7,-12,1]);
  line(c, highlight, 1.4, -9,-3,-6,-8,1,-10,7,-7);
  c.fillStyle = gold;
  for (const [px, py] of [[-21,-11],[13,-21],[24,4],[12,21],[-16,18],[-24,4]]) c.fillRect(px, py, 2, 2);
  c.restore();
}

function flare(c, x, y, age) {
  if (age >= .52 || age < 0) return;
  c.save();
  c.translate(x, y);
  if (age < .075) {
    polygon(c, '#ec7433', [-25,-16,-10,-7,-13,-21,-2,-9,4,-15,5,-5,18,-10,9,-1,12,7,
      0,6,-8,13,-8,6,-21,7,-12,0], false);
    polygon(c, '#fff0b0', [-18,-11,-5,-3,-6,-12,2,-6,5,-8,4,-2,10,-4,6,2,1,4,-7,8,-7,3,
      -15,3,-10,-1], false);
  }
  for (let i = 0; i < 6; i++) {
    const t = age - i * .014;
    if (t < 0) continue;
    const px = -i * 3 - t * (18 + i * 7);
    const py = -(i % 3) * 3 - t * (16 + i * 7);
    const r = 2 + i * .5 + t * 10;
    c.globalAlpha = Math.max(0, (1 - t / .52) * .32);
    polygon(c, i % 2 ? '#c1c6c7' : '#e5e0d6', [px-r,py,px-r*.6,py-r*.7,px+r*.5,py-r,
      px+r,py-r*.3,px+r*.7,py+r*.6,px-r*.3,py+r*.7], false);
  }
  c.restore();
}

const FIREARMS = new Set(['bayonet','musket','rifle','pistol']);
const THRUSTS = new Set(['thrust','poke','lowpoke','stab','lunge','bash','sbash']);
const SUPPORT = new Set(['bayonet','musket','rifle','spear','bow','crossbow']);
const LENGTH = { pistol:60, rifle:129, musket:120, bayonet:120, spear:124,
  sword:87, sabre:87, bow:75, crossbow:79 };

export function createViewmodel(ranged) {
  const canvas = document.createElement('canvas');
  canvas.id = 'smm-fps-viewmodel';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d');
  let last = 0;
  let stride = 0;
  let gait = 0;
  let width = 0;
  let height = 0;

  return {
    canvas,
    reset() { last = stride = gait = 0; },
    render(u, now, shotTime) {
      canvas.style.display = u ? 'block' : 'none';
      if (!u || !c) return;
      if (width !== innerWidth || height !== innerHeight) {
        width = innerWidth;
        height = innerHeight;
        const scale = Math.max(1, Math.floor(Math.min(width / 390, height / 220)));
        canvas.style.width = `${W * scale}px`;
        canvas.style.height = `${H * scale}px`;
        canvas.style.left = `${Math.round(width / 2 - 68 * scale)}px`;
        canvas.style.bottom = '0';
      }

      const kind = weaponKind(u, ranged);
      const gun = FIREARMS.has(kind);
      const len = LENGTH[kind];
      const speed = Math.hypot(u.vx3 || 0, u.vz3 || 0);
      const dt = last ? Math.min((now - last) / 1000, .05) : 0;
      last = now;
      gait += (limit(speed / 5.2, 0, 1) - gait) * (1 - Math.exp(-12 * dt));
      stride += dt * (5.5 + speed * 1.25);
      const t = now / 1000;
      const shotAge = (now - shotTime) / 1000;
      const recoil = gun && shotAge < .3 ? Math.exp(-shotAge * 15) : 0;
      const reload = gun && u.reload > 0 && u.rlMax > 0 ? limit(1 - u.reload / u.rlMax, 0, 1) : null;
      const roll = reload == null ? 0 : ease(reload / .13) * ease((1 - reload) / .16);
      const act = u.state === 'act' && u.act && !u.act.A?.missile ? u.act : null;
      const phase = act ? limit(u.st / Math.max(.1, act.dur || u.dur || .6), 0, 1) : 0;
      const strike = act ? Math.sin(Math.PI * phase) ** 2 : 0;
      const thrust = THRUSTS.has(act?.n) || kind === 'spear' || kind === 'bayonet';
      const uniform = u.pal?.coat;
      const sleeve = typeof uniform === 'string' && uniform.startsWith('#') ? uniform : '#273b51';
      const x = Math.round((kind === 'pistol' ? 100 : 63) + Math.sin(stride) * 5 * gait
        + Math.sin(t * 1.7) * 1.8 + recoil * 8 + roll * 48 + strike * (thrust ? -11 : 21));
      const y = Math.round((kind === 'pistol' ? 76 : 49) + Math.cos(stride * 2) * 4 * gait
        + Math.sin(t * 2.2) * 1.4 - recoil * 7 - roll * 23 - strike * (thrust ? 17 : 8));
      const swing = thrust ? -.12 * strike : .82 * Math.sin(phase * 2 * Math.PI) * strike;
      const base = (kind === 'pistol' ? .61 : .69) + gait * .04 + swing;
      const tilt = base + (1.28 - base) * roll + recoil * .085;
      const cos = Math.cos(tilt);
      const sin = Math.sin(tilt);
      const at = (px, py) => [Math.round(x + px*cos - py*sin), Math.round(y + px*sin + py*cos)];

      c.clearRect(0, 0, W, H);
      if (u.shieldy?.() || kind === 'shield') {
        shield(c, Math.round(42 + strike * 15), Math.round(126 - (u.guardT > 0 ? 23 : 0) - strike * 19),
          u.guardT > 0, sleeve);
      }
      if (!len) {
        if (kind === 'unarmed') {
          arm(c, 60 - strike*6, 131 - strike*12, 37, 166, true, sleeve);
          arm(c, 135 - strike*20, 130 - strike*38, 178, 166, false, sleeve);
        }
        return;
      }

      if (SUPPORT.has(kind) && roll < .15) arm(c, ...at(len*.51, 10), 66, 162, true, sleeve);
      c.save();
      c.translate(x, y);
      c.rotate(tilt);
      if (gun) firearm(c, kind, len);
      else if (kind === 'bow' || kind === 'crossbow') bow(c, kind, len);
      else blade(c, kind, len);
      c.restore();

      const grip = gun ? len*.9 : kind === 'bow' ? len*.68 : kind === 'spear' ? len : len+14;
      arm(c, ...at(grip, gun ? 11 : 3), 207, 183, false, sleeve);
      if (reload != null && roll >= .15) {
        const ram = reload > .39 && reload < .85 && kind !== 'pistol';
        const motion = ram ? Math.sin((reload - .39) / .46 * Math.PI * 3) : 0;
        const hand = at(reload < .22 ? len*.78 : 10 - motion*18, -8);
        if (ram) {
          line(c, ink, 3, ...at(-50-motion*18,-2), ...at(13-motion*18,-2));
          line(c, silver, 1.2, ...at(-50-motion*18,-2), ...at(13-motion*18,-2));
        } else if (reload < .39) {
          polygon(c, cuff, [hand[0]-5,hand[1]-8,hand[0]+2,hand[1]-11,hand[0]+7,hand[1]-2,hand[0],hand[1]+1]);
        }
        arm(c, ...hand, 58, 158, true, sleeve);
      }
      if (gun) flare(c, x, y - 2, shotAge);
    },
  };
}
