import { createViewmodel, weaponKind } from './viewmodel.js';
import { createSoldiers3D } from './soldiers3d.js';
import { loadSettings, createSounds, createDamageMarker, createMenu } from './feel.js';

// True First-Person Camera & Modern CoD-Style HUD for SEND MORE MEN (direct control of a soldier)
// Toggle Camera: [V] (FIRST-PERSON -> SHOULDER -> VANILLA) | Toggle HUD: [Alt+H] | Mouse Look: left-click the battlefield

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function getWeaponLabel(u) {
  if (!u) return 'UNARMED';
  if (u.rng && u.rng.name) return String(u.rng.name).toUpperCase();
  if (u.T && u.T.ranged) {
    const map = {
      line: 'SMOOTH MUSKET',
      voltige: 'VOLTIGEUR MUSKET',
      baker: 'BAKER RIFLE',
      flintlock: 'FLINTLOCK PISTOL',
      bow: 'WAR BOW',
      longbow: 'LONGBOW',
      crossbow: 'CROSSBOW',
    };
    return map[u.T.ranged] || String(u.T.ranged).toUpperCase();
  }
  if (u.weapon) {
    const map = {
      bayonet: 'FIXED BAYONET',
      sabre: 'CAVALRY SABRE',
      palasch: 'HEAVY PALASCH',
      sword: 'OFFICER SWORD',
      lance: 'LANCE',
      spear: 'SPEAR',
      fists: 'UNARMED',
    };
    return map[u.weapon] || String(u.weapon).toUpperCase();
  }
  return 'SIDEARM';
}

const COMPASS_LABELS = [
  [0, 'E'],
  [45, 'SE'],
  [90, 'S'],
  [135, 'SW'],
  [180, 'W'],
  [225, 'NW'],
  [270, 'N'],
  [315, 'NE'],
];

const CAM_MODES = ['FIRST-PERSON', 'SHOULDER', 'VANILLA'];

export function init(M) {
  const style = document.createElement('style');
  style.id = 'smm-fps-hud-style';
  style.textContent = `
    #smm-fps-root {
      position: fixed;
      inset: 0;
      pointer-events: none;
      user-select: none;
      display: none;
      z-index: 9300;
      font-family: "Segoe UI", Inter, system-ui, -apple-system, sans-serif;
      color: #f4f6f8;
    }
    #smm-fps-root * { box-sizing: border-box; }

    #smm-fps-vig {
      position: fixed;
      inset: 0;
      pointer-events: none;
      opacity: 0;
      transition: opacity 0.14s ease-out;
      background: radial-gradient(circle at center, transparent 48%, rgba(190, 22, 22, 0.58) 100%);
    }

    #smm-fps-compass {
      position: fixed;
      top: 96px;
      left: 50%;
      transform: translateX(-50%);
      width: 280px;
      height: 28px;
      background: linear-gradient(90deg, transparent, rgba(10, 14, 20, 0.72) 18%, rgba(10, 14, 20, 0.72) 82%, transparent);
      overflow: hidden;
    }
    #smm-fps-compass-track { position: relative; width: 100%; height: 100%; }
    .fps-cmp-lbl {
      position: absolute;
      top: 6px;
      transform: translateX(-50%);
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 1px;
      color: rgba(240, 244, 248, 0.88);
      text-shadow: 0 1px 3px rgba(0,0,0,0.9);
    }
    .fps-cmp-caret {
      position: absolute;
      top: 0;
      left: 50%;
      transform: translateX(-50%);
      width: 0;
      height: 0;
      border-left: 4px solid transparent;
      border-right: 4px solid transparent;
      border-top: 5px solid #f2c96e;
    }

    #smm-fps-xhair {
      position: fixed;
      left: 50%;
      top: 50%;
      width: 0;
      height: 0;
    }
    .fps-xh-tick {
      position: absolute;
      background: rgba(255, 255, 255, 0.94);
      box-shadow: 0 0 2px rgba(0, 0, 0, 0.95);
    }
    .fps-xh-t { width: 2px; height: 8px; left: -1px; top: -14px; }
    .fps-xh-b { width: 2px; height: 8px; left: -1px; top: 6px; }
    .fps-xh-l { width: 8px; height: 2px; left: -14px; top: -1px; }
    .fps-xh-r { width: 8px; height: 2px; left: 6px; top: -1px; }
    .fps-xh-dot {
      position: absolute;
      width: 2px;
      height: 2px;
      left: -1px;
      top: -1px;
      background: #f2c96e;
    }

    #smm-fps-hitm {
      position: fixed;
      left: 50%;
      top: 50%;
      width: 22px;
      height: 22px;
      transform: translate(-50%, -50%) scale(0.85);
      opacity: 0;
      transition: opacity 0.09s ease-out, transform 0.09s ease-out;
    }
    #smm-fps-hitm::before, #smm-fps-hitm::after {
      content: "";
      position: absolute;
      left: 50%;
      top: 50%;
      width: 20px;
      height: 2px;
      background: #f6f7f9;
      box-shadow: 0 0 4px rgba(0,0,0,0.9);
    }
    #smm-fps-hitm::before { transform: translate(-50%, -50%) rotate(45deg); }
    #smm-fps-hitm::after { transform: translate(-50%, -50%) rotate(-45deg); }
    #smm-fps-hitm.kill::before, #smm-fps-hitm.kill::after { background: #ff443a; }
    body.smm-fps-active :is(#pcx, #pcme, #pcgr, #pclk) { visibility: hidden; }
    body.smm-fps-hud-visible :is(#pcl, #pcr, #pcp, #dmgp) { visibility: hidden; }
    body.smm-fps-hud-visible :is(#minimap, #hudmm) { margin-bottom: 94px; }
    #smm-fps-viewmodel {
      position: fixed;
      pointer-events: none;
      image-rendering: pixelated;
      z-index: 9299;
      display: none;
    }
    #smm-fps-hitm.show { opacity: 1; transform: translate(-50%, -50%) scale(1.1); }

    #smm-fps-bl {
      position: fixed;
      left: 26px;
      bottom: 24px;
      min-width: 228px;
      padding: 10px 14px;
      background: linear-gradient(90deg, rgba(10, 14, 20, 0.84), rgba(10, 14, 20, 0.35));
      border-left: 3px solid #f2c96e;
    }
    .fps-unit-name {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 1.2px;
      color: rgba(235, 240, 246, 0.85);
      text-transform: uppercase;
      margin-bottom: 2px;
    }
    .fps-hp-row { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
    .fps-hp-num { font-size: 28px; font-weight: 800; line-height: 1; font-variant-numeric: tabular-nums; }
    .fps-mor-pill { font-size: 10px; font-weight: 700; letter-spacing: 0.8px; padding: 2px 6px; background: rgba(255,255,255,0.12); }
    .fps-bar-track { width: 100%; height: 4px; background: rgba(255,255,255,0.16); margin-top: 7px; overflow: hidden; }
    .fps-bar-fill { height: 100%; background: #fff; }
    .fps-stam-track { width: 100%; height: 2px; background: rgba(255,255,255,0.1); margin-top: 4px; overflow: hidden; }
    .fps-stam-fill { height: 100%; background: #8ec5ff; }

    #smm-fps-br {
      position: fixed;
      right: 26px;
      bottom: 24px;
      min-width: 228px;
      padding: 10px 14px;
      text-align: right;
      background: linear-gradient(270deg, rgba(10, 14, 20, 0.84), rgba(10, 14, 20, 0.35));
      border-right: 3px solid #f2c96e;
    }
    .fps-wpn-name { font-size: 11px; font-weight: 700; letter-spacing: 1.2px; color: #f2c96e; text-transform: uppercase; margin-bottom: 2px; }
    .fps-ammo-row { display: flex; align-items: baseline; justify-content: flex-end; gap: 6px; font-variant-numeric: tabular-nums; }
    .fps-ammo-big { font-size: 28px; font-weight: 800; line-height: 1; }
    .fps-ammo-sub { font-size: 12px; font-weight: 600; color: rgba(240,244,248,0.68); }
    .fps-rld-wrap { margin-top: 7px; height: 4px; width: 100%; background: rgba(255,255,255,0.14); overflow: hidden; }
    .fps-rld-fill { height: 100%; background: #f2c96e; width: 0%; }
    .fps-hints { margin-top: 6px; font-size: 10px; font-weight: 600; letter-spacing: 0.6px; color: rgba(235,240,246,0.72); }

    .fps-cam-badge {
      position: fixed;
      top: 130px;
      left: 50%;
      transform: translateX(-50%);
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 1.2px;
      color: #f2c96e;
      background: rgba(10, 14, 20, 0.78);
      padding: 3px 10px;
      opacity: 0;
      transition: opacity 0.25s ease;
    }
    .fps-cam-badge.show { opacity: 1; }
  `;
  document.head.appendChild(style);

  const root = document.createElement('div');
  root.id = 'smm-fps-root';
  root.innerHTML = `
    <div id="smm-fps-vig"></div>
    <div id="smm-fps-compass">
      <div id="smm-fps-compass-track"></div>
      <div class="fps-cmp-caret"></div>
    </div>
    <div id="smm-fps-cam-badge" class="fps-cam-badge"></div>
    <div id="smm-fps-xhair">
      <div class="fps-xh-tick fps-xh-t"></div>
      <div class="fps-xh-tick fps-xh-b"></div>
      <div class="fps-xh-tick fps-xh-l"></div>
      <div class="fps-xh-tick fps-xh-r"></div>
      <div class="fps-xh-dot"></div>
    </div>
    <div id="smm-fps-hitm"></div>
    <div id="smm-fps-bl">
      <div class="fps-unit-name" id="fps-uname">SOLDIER</div>
      <div class="fps-hp-row">
        <div class="fps-hp-num" id="fps-hp">100</div>
        <div class="fps-mor-pill" id="fps-mor">STEADY</div>
      </div>
      <div class="fps-bar-track"><div class="fps-bar-fill" id="fps-hp-bar"></div></div>
      <div class="fps-stam-track"><div class="fps-stam-fill" id="fps-stam-bar"></div></div>
    </div>
    <div id="smm-fps-br">
      <div class="fps-wpn-name" id="fps-wpn">MUSKET</div>
      <div class="fps-ammo-row">
        <span class="fps-ammo-big" id="fps-ammo">1</span>
        <span class="fps-ammo-sub" id="fps-ammo-sub">READY</span>
      </div>
      <div class="fps-rld-wrap"><div class="fps-rld-fill" id="fps-rld-bar"></div></div>
      <div class="fps-hints">[V] CAM &nbsp;•&nbsp; [ALT+H] HUD &nbsp;•&nbsp; [ALT+O] SETTINGS<span id="fps-lock-hint"></span></div>
    </div>
  `;
  document.body.appendChild(root);

  const elVig = root.querySelector('#smm-fps-vig');
  const elCmpTrack = root.querySelector('#smm-fps-compass-track');
  const elCamBadge = root.querySelector('#smm-fps-cam-badge');
  const elXhT = root.querySelector('.fps-xh-t');
  const elXhB = root.querySelector('.fps-xh-b');
  const elXhL = root.querySelector('.fps-xh-l');
  const elXhR = root.querySelector('.fps-xh-r');
  const elHitm = root.querySelector('#smm-fps-hitm');
  const elUName = root.querySelector('#fps-uname');
  const elHp = root.querySelector('#fps-hp');
  const elMor = root.querySelector('#fps-mor');
  const elHpBar = root.querySelector('#fps-hp-bar');
  const elStamBar = root.querySelector('#fps-stam-bar');
  const elWpn = root.querySelector('#fps-wpn');
  const elAmmo = root.querySelector('#fps-ammo');
  const elAmmoSub = root.querySelector('#fps-ammo-sub');
  const elRldBar = root.querySelector('#fps-rld-bar');

  let camMode = 0;
  let hudEnabled = true;
  let hudUnit = null;
  let lookUnit = null;
  let lastHp = 0;
  let dmgFlash = 0;
  let yaw = 0;
  let pitch = 0;
  let hitmTimer = null;
  let badgeTimer = null;
  let savedFov = null;
  let lockCanvas = null;
  let unlockTime = -Infinity;
  let shotTime = -Infinity;
  const viewmodel = createViewmodel(M.Gt);
  const seen = new Set(); // men the game has shown lately
  let seenAt = 0;
  document.body.appendChild(viewmodel.canvas);
  const soldiers = createSoldiers3D(M);
  const settings = loadSettings();
  const sounds = createSounds(M, settings);
  const damageMarker = createDamageMarker();
  const menu = createMenu(settings);
  let aiming = false;
  let ads = 0;          // 0 hip .. 1 sights
  let kick = 0;         // camera recoil, decays
  let bobPhase = 0;
  let bobAmount = 0;
  let camTime = 0;
  let wasReloading = false;
  let lastAct = null;
  const canAim = unit => !!unit.rng && !unit.wsM && !!unit.canShoot?.() && !unit.shieldy?.();

  function showCamToast(text) {
    elCamBadge.textContent = `CAM: ${text}`;
    elCamBadge.classList.add('show');
    clearTimeout(badgeTimer);
    badgeTimer = setTimeout(() => elCamBadge.classList.remove('show'), 1600);
  }

  // without this a parried or armoured hit looks like a miss
  function showBlocked() {
    showCamToast('BLOCKED');
    elCamBadge.textContent = 'BLOCKED';
    sounds.blocked(getControlledUnit());
  }

  function flashHitmarker(kill) {
    elHitm.classList.toggle('kill', kill);
    elHitm.classList.remove('show');
    void elHitm.offsetWidth;
    elHitm.classList.add('show');
    clearTimeout(hitmTimer);
    hitmTimer = setTimeout(() => elHitm.classList.remove('show'), 160);
  }

  function updateCompass(yawRad) {
    let deg = ((yawRad * 180) / Math.PI) % 360;
    if (deg < 0) deg += 360;
    let html = '';
    for (const [b, lbl] of COMPASS_LABELS) {
      let d = b - deg;
      while (d > 180) d -= 360;
      while (d < -180) d += 360;
      if (Math.abs(d) > 88) continue;
      const pct = 50 + (d / 88) * 48;
      html += `<span class="fps-cmp-lbl" style="left:${pct.toFixed(1)}%;">${lbl}</span>`;
    }
    elCmpTrack.innerHTML = html;
  }

  const TAU = 2 * Math.PI;
  const PITCH_LIMIT = 1.34;
  // Vanilla ar stores a cursor distance (0..2600). Local FPS commands keep
  // pitch and the low yaw bits here so the simulation can replay the same aim.
  const FPS_AIM = 4096;
  const AIM_SUBDIVISIONS = 16;
  const aimHeading = angle => Math.round(angle / TAU * 1024 + 1024) % 1024;

  const API = window.SMMMods?.v1 || null;
  const hasHook = name => !!(API && Array.isArray(API.hooks) && API.hooks.includes(name));
  const useOfficialCamera = hasHook('camera');
  const useOfficialGround = hasHook('groundHeight');
  const useOfficialControlled = hasHook('controlled');
  if (API && typeof API.mod === 'function') {
    try {
      API.mod({ name: 'First-Person Mode', version: '2.1.0' });
    } catch (err) {
      console.warn('[SMM-FirstPerson] SMMMods.v1.mod() refused:', err);
    }
  }
  const groundY = (x, z) => {
    if (useOfficialGround) {
      const gy = API.groundHeight(x, z);
      if (Number.isFinite(gy)) return gy;
    }
    return M.md(x, z);
  };

  function getControlledUnit() {
    const unit = M.fpsUnit?.();
    return unit?.active() ? unit : null;
  }

  function syncLook(unit) {
    if (lookUnit !== unit) {
      lookUnit = unit;
      const official = useOfficialControlled ? API.controlled() : null;
      const face = official && Number.isFinite(official.facing) ? official.facing : unit.face;
      yaw = Number.isFinite(face) ? face : 0;
      pitch = 0;
      shotTime = -Infinity;
      aiming = false;
      ads = kick = 0;
      viewmodel.reset();
    }
  }

  function heading(unit) {
    if (camMode !== 0 || !M.fpsInput?.() || unit !== getControlledUnit()) return null;
    syncLook(unit);
    return yaw;
  }

  // the enemy under the crosshair: nearest one inside a narrow cone, in reach of `range`
  function aimedAt(unit, range, cone) {
    let best = null, score = Infinity;
    for (const other of seen) {
      if (other.team === unit.team || !other.alive || other.gone) continue;
      const dx = other.x - unit.x, dz = other.z - unit.z, d = Math.hypot(dx, dz);
      if (d > range + (other.rad || .4)) continue;
      const off = Math.abs(Math.atan2(Math.sin(Math.atan2(dz, dx) - yaw), Math.cos(Math.atan2(dz, dx) - yaw)));
      if (off > cone + Math.atan2(other.rad || .4, Math.max(.5, d))) continue;
      const value = d * (1 + off * 2);
      if (value < score) { score = value; best = other; }
    }
    return best;
  }

  function command(unit, keys) {
    let angle = heading(unit);
    if (angle == null) return null;
    if (unit.emplG || unit.G?.mortar) {
      // mounted guns and mortars aim at a point on the ground: where the crosshair meets it
      const distance = pitch < -0.01 ? Math.min(150, 1.3 / Math.tan(-pitch)) : 90;
      return [keys, aimHeading(angle), Math.max(20, Math.round(distance * 4))];
    }
    if (!M.fpsLocal()) return [keys, aimHeading(angle), 100];
    const turns = ((angle / TAU % 1) + 1) % 1;
    const steps = 1024 * AIM_SUBDIVISIONS;
    const packedYaw = Math.round(turns * steps) % steps;
    const packedPitch = Math.round((pitch + PITCH_LIMIT) * 1000);
    return [keys, Math.floor(packedYaw / AIM_SUBDIVISIONS),
      FPS_AIM + packedPitch * AIM_SUBDIVISIONS + packedYaw % AIM_SUBDIVISIONS];
  }

  // how far to throw, told by how high the player looks: level about 18 m, up to 40
  window.__smmAimRange = packed =>
    clamp(18 + (Math.floor((packed - FPS_AIM) / AIM_SUBDIVISIONS) / 1000 - PITCH_LIMIT) * 40, 4, 40);

  function combatHeading(unit) {
    const pc = M.fpsControl?.(unit);
    if (!pc || pc.ah < 0 || pc.ar < FPS_AIM || !M.fpsLocal()) return null;
    return (pc.ah + ((pc.ar - FPS_AIM) % AIM_SUBDIVISIONS) / AIM_SUBDIVISIONS) * TAU / 1024;
  }

  function eye(unit) {
    // as tall as the 3D men around, so nobody looks down on the player
    const tall = soldiers?.eyeLevel() || 1.56;
    const stance = unit.stance === 'prone' ? 0.47 : unit.stance === 'kneel' ? tall * 0.72 : tall;
    const saddle = unit.T?.mount && !unit.T.vehicle ? 0.85 : 0;
    const official = useOfficialControlled ? API.controlled() : null;
    const ux = official && Number.isFinite(official.x) ? official.x : unit.x;
    const uy = official && Number.isFinite(official.y) ? official.y : unit.y;
    const uz = official && Number.isFinite(official.z) ? official.z : unit.z;
    const y = Math.max(uy + stance + saddle, groundY(ux, uz) + 0.36);
    return { x: ux, y, z: uz };
  }

  function combatRay(unit) {
    const angle = combatHeading(unit);
    if (angle == null) return null;
    const pc = M.fpsControl(unit);
    const elevation = Math.floor((pc.ar - FPS_AIM) / AIM_SUBDIVISIONS) / 1000 - PITCH_LIMIT;
    return {
      ...eye(unit),
      dx: Math.cos(angle) * Math.cos(elevation),
      dy: Math.sin(elevation),
      dz: Math.sin(angle) * Math.cos(elevation),
    };
  }

  function rangedTarget(unit) {
    const angle = combatHeading(unit);
    if (angle == null || unit.emplG || unit.G?.mortar) return null;
    const distance = clamp(unit.rng?.range?.[1] || 25, 2, 60);
    return [null, unit.x + Math.cos(angle) * distance, unit.z + Math.sin(angle) * distance, distance];
  }

  // the game has just created a bullet or arrow: send the player's own along the crosshair
  function projectile(projectile) {
    const unit = projectile.sh;
    if (!unit || unit !== getControlledUnit() || camMode !== 0 || projectile.kind === 'nade') return;
    shotTime = performance.now();
    kick = 1;
    sounds.shot(unit, projectile.kind);
    if (!M.fpsLocal()) return; // network match: the bullet must be the same for everyone
    const spread = () => (Math.random() - 0.5) * (ads > 0.5 ? 0.004 : 0.016);
    const angle = yaw + spread();
    let speed = Math.hypot(projectile.vx, projectile.vy, projectile.vz);
    if (projectile.kind === 'jav') speed = clamp(speed, 20, 28); // a thrown spear always carries
    // arrows and spears drop: lift them so they land where the crosshair points
    let lift = 0;
    if (projectile.kind !== 'ball' && speed > 1) {
      const enemy = aimedAt(unit, 90, 0.08);
      const distance = enemy ? Math.hypot(enemy.x - unit.x, enemy.z - unit.z) : 25;
      lift = 0.5 * Math.asin(Math.min(1, (projectile.g || 9.8) * distance / (speed * speed)));
    }
    const elevation = pitch + lift + spread();
    const { x, y, z } = eye(unit);
    projectile.x = projectile.x0 = x;
    projectile.y = y - 0.06;
    projectile.z = projectile.z0 = z;
    projectile.vx = Math.cos(angle) * Math.cos(elevation) * speed;
    projectile.vy = Math.sin(elevation) * speed;
    projectile.vz = Math.sin(angle) * Math.cos(elevation) * speed;
  }
  window.__smmShot = projectile;

  function meleeTarget(unit, candidates, reach, canHit = () => true) {
    const ray = combatRay(unit);
    if (!ray) return null;
    let target = null;
    let distance = Infinity;
    const horizontal = ray.dx * ray.dx + ray.dz * ray.dz;
    for (const candidate of candidates) {
      if (candidate.team === unit.team || !candidate.alive || candidate.gone || !canHit(candidate)) continue;
      const x = candidate.x - ray.x;
      const z = candidate.z - ray.z;
      const radius = clamp(candidate.rad || 0.38, 0.24, 1.4);
      if (Math.hypot(x, z) > reach + radius * 0.5) continue;
      const along = (x * ray.dx + z * ray.dz) / horizontal;
      const lateral = (x * ray.dz - z * ray.dx) ** 2 / horizontal;
      if (lateral > radius * radius) continue;
      const halfChord = Math.sqrt((radius * radius - lateral) / horizontal);
      let near = Math.max(along - halfChord, 0.05);
      let far = Math.min(along + halfChord, distance, reach / Math.sqrt(horizontal));
      const height = candidate.down ? 0.56 : Math.max(0.6, candidate.bodyH() * candidate.sc);
      const bottom = candidate.y;
      const top = bottom + height;
      if (Math.abs(ray.dy) < 1e-6) {
        if (ray.y < bottom || ray.y > top) continue;
      } else {
        const a = (bottom - ray.y) / ray.dy;
        const b = (top - ray.y) / ray.dy;
        near = Math.max(near, Math.min(a, b));
        far = Math.min(far, Math.max(a, b));
      }
      if (near > far) continue;
      const endX = ray.x + ray.dx * near;
      const endY = ray.y + ray.dy * near;
      const endZ = ray.z + ray.dz * near;
      if (!M.fpsUnobstructed(ray.x, ray.y, ray.z, endX, endY, endZ)) continue;
      if (ray.y + ray.dy * near * 0.5 < M.md((ray.x + endX) / 2, (ray.z + endZ) / 2)) continue;
      distance = near;
      target = candidate;
    }
    return { target };
  }

  function consume(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
    return true;
  }

  function releaseLock() {
    if (lockCanvas && document.pointerLockElement === lockCanvas) {
      unlockTime = performance.now();
      document.exitPointerLock();
    }
    lockCanvas = null;
  }

  function look(dx, dy) {
    const speed = settings.sensitivity * (1 - 0.45 * ads);
    yaw = ((yaw + dx * speed) % TAU + TAU) % TAU;
    // a mounted gun only swings so far: stop the view where the barrel stops
    const mount = getControlledUnit()?.emplG;
    if (mount && Number.isFinite(mount.a)) {
      const off = Math.atan2(Math.sin(yaw - mount.a), Math.cos(yaw - mount.a));
      yaw = ((mount.a + Math.max(-0.85, Math.min(0.85, off))) % TAU + TAU) % TAU;
    }
    pitch = clamp(pitch - dy * speed * (settings.invertY ? -1 : 1), -PITCH_LIMIT, PITCH_LIMIT);
  }

  // right stick looks around; movement and attacks stay the game's own controller handling
  function stick(dt) {
    const pad = [...(navigator.getGamepads?.() || [])].find(p => p?.mapping === 'standard');
    if (!pad) return;
    const curve = v => (Math.abs(v) < 0.15 ? 0 : v * Math.abs(v));
    look(curve(pad.axes[2]) * 3 * dt, curve(pad.axes[3]) * 2.2 * dt);
  }

  function pointer(event, input, bits) {
    const unit = getControlledUnit();
    if (!unit || heading(unit) == null) return false;
    const canvas = document.getElementById('gl');
    const locked = !!canvas && document.pointerLockElement === canvas;
    if (!locked && event.target !== canvas) return false;
    input.mdrag = null;
    if (event.button === 0 && !locked) {
      lockCanvas = canvas;
      try {
        canvas.requestPointerLock()?.catch(error => console.warn('[SMM-FirstPerson] Pointer lock', error));
      } catch (error) {
        console.warn('[SMM-FirstPerson] Pointer lock', error);
      }
    } else if (event.button === 0) {
      input.lmb = true;
      input.latch |= bits.STRIKE;
      M.draw?.(unit, true); // the game's own release handler lets the arrow or spear go
    } else if (event.button === 2 && locked && canAim(unit)) {
      aiming = true;
    } else if (event.button === 2 && locked) {
      input.rmb = true;
      input.latch |= bits.DEF;
    }
    return consume(event);
  }

  function move(event, input, bits) {
    const unit = getControlledUnit();
    const canvas = document.getElementById('gl');
    const locked = !!canvas && document.pointerLockElement === canvas;
    if (!unit || heading(unit) == null || (!locked && event.target !== canvas)) return false;
    if (locked) {
      look((event.movementX || 0) * 0.0028, (event.movementY || 0) * 0.0024);
      // Chromium emits a move with a changed button when the other button is held.
      if ((event.button === 0 && event.buttons & 1) || (event.button === 2 && event.buttons & 2)) {
        pointer(event, input, bits);
      }
    }
    if (!(event.buttons & 1)) input.lmb = false;
    if (!(event.buttons & 2)) input.rmb = aiming = false;
    return consume(event);
  }

  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement === lockCanvas && lockCanvas) {
      if (camMode !== 0 || !getControlledUnit() || !M.fpsInput()) releaseLock();
    } else if (lockCanvas) {
      unlockTime = performance.now();
      lockCanvas = null;
      M.fpsClear?.();
    }
  });

  function escape(event) {
    if (lockCanvas || performance.now() - unlockTime < 150) {
      releaseLock();
      M.fpsClear?.();
      return consume(event);
    }
    return false;
  }

  const spawnOpen = () => document.getElementById('smm-sp')?.style.display === 'flex';

  function passThroughKey(event) {
    return (event.code === 'F9' || event.code === 'F10' ||
      (event.altKey && ['KeyN', 'KeyS'].includes(event.code)) ||
      (spawnOpen() && event.code === 'KeyB')) && !!getControlledUnit();
  }

  function passThroughPointer(event) {
    return event.target?.closest?.('#smm-sp, #nap-hud-root, #smm-fps-menu') ||
      (event.button === 0 && document.body.classList.contains('smm-sp-placing'));
  }

  function key(event) {
    if (!M.fpsInput?.() || !getControlledUnit() ||
        event.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return false;
    if (event.code === 'KeyV' && !event.altKey && !event.ctrlKey && !event.metaKey) {
      if (!event.repeat) {
        camMode = (camMode + 1) % CAM_MODES.length;
        releaseLock();
        M.fpsClear();
        if (camMode === 0) lookUnit = null;
        showCamToast(CAM_MODES[camMode]);
      }
      return consume(event);
    }
    if (event.code === 'KeyO' && event.altKey && !event.ctrlKey && !event.metaKey) {
      if (!event.repeat) {
        releaseLock();
        M.fpsClear();
        menu.toggle();
      }
      return consume(event);
    }
    if (event.code === 'KeyH' && event.altKey && !event.ctrlKey && !event.metaKey) {
      if (!event.repeat) hudEnabled = !hudEnabled;
      return consume(event);
    }
    return false;
  }

  // world direction for "forward/right" keys, so WASD goes where the player looks
  window.__smmMove = (forward, right) => {
    const unit = getControlledUnit();
    if (!unit || camMode === 2 || !M.fpsInput()) return null;
    syncLook(unit);
    return [Math.cos(yaw) * forward - Math.sin(yaw) * right, Math.sin(yaw) * forward + Math.cos(yaw) * right];
  };

  // only the local player, never in a network match: everyone there must simulate the same
  const local = () => (camMode !== 2 && M.fpsLocal() ? getControlledUnit() : null);
  window.__smmMoveOn = () => !!local() && !!M.fpsInput();

  // from eye level the game's reach feels far too short, so the player's blade goes a bit further
  const reach = M.Bb.prototype.reach;
  M.Bb.prototype.reach = function () {
    const value = reach.call(this);
    return this === local() ? value * 1.35 + 0.6 : value;
  };

  // the blow lands on whoever is under the crosshair; the game still decides block, armour and damage
  const onStrike = M.Bb.prototype.onStrike;
  M.Bb.prototype.onStrike = function (...args) {
    if (this !== local() || this.act?.A?.missile) return onStrike.apply(this, args);
    this.face = yaw;
    const target = aimedAt(this, this.reach(), .45);
    if (target) this.act.tgt = this.target = target;
    const before = target?.hp;
    const result = onStrike.apply(this, args);
    if (target && target.alive && target.hp === before) showBlocked();
    return result;
  };

  window.__smmFps = { heading, aimHeading, command, combatHeading, key, escape, pointer, move,
    passThroughKey, passThroughPointer, projectile, rangedTarget, meleeTarget };

  function showDamage(target, attacker, before, aliveBefore) {
    if (attacker !== target && attacker === getControlledUnit() && attacker.team !== target.team &&
        target.hp < before) {
      const kill = aliveBefore && !target.alive;
      flashHitmarker(kill);
      if (kill) sounds.kill(target);
      else sounds.hit(target, target.G?.body === 'mail' || target.G?.body === 'cuirass');
    }
    if (target === getControlledUnit() && attacker !== target && target.hp < before) {
      sounds.hurt(target);
      const facing = camMode === 2 ? target.face : yaw;
      damageMarker.show(Math.atan2(attacker.z - target.z, attacker.x - target.x) - facing);
    }
  }

  const soldier = M.Bb.prototype;
  const takeHit = soldier.takeHit;
  soldier.takeHit = function (attacker, ...args) {
    const before = this.hp;
    const aliveBefore = this.alive;
    const result = takeHit.call(this, attacker, ...args);
    if (attacker) showDamage(this, attacker, before, aliveBefore);
    return result;
  };

  // Armor glances bypass takeHit, but can still reduce HP.
  const resolveHit = soldier.resolveHit;
  const takeGlance = soldier.glance;
  const projHit = soldier.projHit;
  let glancingAttacker;
  soldier.resolveHit = function (target, ...args) {
    if (this !== getControlledUnit()) return resolveHit.call(this, target, ...args);
    const previous = glancingAttacker;
    glancingAttacker = this;
    try {
      return resolveHit.call(this, target, ...args);
    } finally {
      glancingAttacker = previous;
    }
  };
  soldier.projHit = function (projectile, ...args) {
    const attacker = projectile?.sh;
    if (!attacker || attacker !== getControlledUnit()) return projHit.call(this, projectile, ...args);
    const previous = glancingAttacker;
    glancingAttacker = attacker;
    try {
      return projHit.call(this, projectile, ...args);
    } finally {
      glancingAttacker = previous;
    }
  };
  soldier.glance = function (...args) {
    const before = this.hp;
    const aliveBefore = this.alive;
    const result = takeGlance.apply(this, args);
    if (glancingAttacker) showDamage(this, glancingAttacker, before, aliveBefore);
    return result;
  };

  function restoreFov(camera) {
    if (savedFov == null) return;
    camera.fov = savedFov;
    camera.updateProjectionMatrix();
    savedFov = null;
  }

  function watch() {
    const shown = window.__smm3d;
    if (!shown || shown.watching) return;
    window.__smm3d = Object.assign((man, ...rest) => {
      seen.add(man);
      return shown(man, ...rest);
    }, { watching: true });
  }

  // Shared camera-state step (used by official SMMMods.v1.camera and legacy fallback)
  let officialDt = null;
  if (hasHook('frame')) {
    API.on('frame', info => {
      if (info && Number.isFinite(info.dt)) officialDt = Math.min(0.05, Math.max(0, info.dt));
    });
  }

  function computeCameraView(unit, baseFov) {
    syncLook(unit);
    if (savedFov == null) savedFov = baseFov;
    const now = performance.now();
    const dt = officialDt != null ? officialDt : (camTime ? Math.min(0.05, (now - camTime) / 1000) : 0);
    officialDt = null;
    camTime = now;
    if (M.fpsInput() && !menu.open) stick(dt);
    ads += ((aiming && camMode === 0 && !(unit.reload > 0) ? 1 : 0) - ads) * (1 - Math.exp(-14 * dt));
    kick *= Math.exp(-9 * dt);
    const speed = Math.hypot(unit.vx3 || 0, unit.vz3 || 0);
    bobAmount += (clamp(speed / 5.2, 0, 1) - bobAmount) * (1 - Math.exp(-10 * dt));
    const step = Math.floor(bobPhase / Math.PI);
    bobPhase += dt * (5.5 + speed * 1.25);
    if (bobAmount > 0.25 && Math.floor(bobPhase / Math.PI) !== step) sounds.step(unit);
    const fov = camMode === 0 ? clamp(settings.fov * (1 - 0.34 * ads), 1, 170) : 62;

    const { x, y, z } = eye(unit);
    const fx = Math.cos(yaw) * Math.cos(pitch);
    const fy = Math.sin(pitch);
    const fz = Math.sin(yaw) * Math.cos(pitch);
    if (camMode === 0) {
      const sway = settings.bob * bobAmount * (1 - 0.7 * ads);
      const side = Math.sin(bobPhase) * 0.035 * sway;
      const lift = (Math.abs(Math.sin(bobPhase)) - 0.5) * 0.09 * sway;
      // the kick only moves the picture: the aim the simulation uses stays where the mouse put it
      const up = fy + kick * 0.045;
      const px = x - Math.sin(yaw) * side, pz = z + Math.cos(yaw) * side;
      return { x: px, y: y + lift, z: pz, targetX: px + fx, targetY: y + lift + up, targetZ: pz + fz, fov };
    }
    const cx = x - fx * 4.6 - Math.sin(yaw) * 0.9;
    const cz = z - fz * 4.6 + Math.cos(yaw) * 0.9;
    return {
      x: cx,
      y: Math.max(y + 1.1 - fy * 1.8, groundY(cx, cz) + 1.2),
      z: cz,
      targetX: x + fx * 18,
      targetY: y + fy * 10,
      targetZ: z + fz * 18,
      fov,
    };
  }

  if (useOfficialCamera) {
    API.camera(cam => {
      const unit = getControlledUnit();
      if (!unit || camMode === 2) return;
      return computeCameraView(unit, cam.fov);
    });
  }

  window.__smmCamOverride = function (camera) {
    watch();
    if (performance.now() - seenAt > 3000) { seenAt = performance.now(); for (const m of seen) if (!m.alive || m.gone) seen.delete(m); }
    const unit = getControlledUnit();
    window.__smmFpsHiddenUnit = unit && camMode === 0 ? unit : null;
    if (!unit || camMode === 2) {
      restoreFov(camera);
      soldiers?.update(null, null);
      if (!unit) lookUnit = null;
      return;
    }

    if (!useOfficialCamera) {
      const view = computeCameraView(unit, camera.fov);
      if (Math.abs(camera.fov - view.fov) > 0.05) {
        camera.fov = view.fov;
        camera.updateProjectionMatrix();
      }
      camera.position.set(view.x, view.y, view.z);
      camera.lookAt(view.targetX, view.targetY, view.targetZ);
      camera.updateMatrixWorld();
    }
    soldiers?.update(settings.soldiers ? camera : null, camMode === 0 ? unit : null);
  };

  window.addEventListener('mousemove', event => {
    if (camMode !== 1 || !event.altKey || !M.fpsInput?.()) return;
    const unit = getControlledUnit();
    if (!unit) return;
    syncLook(unit);
    yaw += event.movementX * 0.004;
    pitch = clamp(pitch - event.movementY * 0.0032, -0.75, 0.75);
  });

  window.addEventListener('blur', releaseLock);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) releaseLock();
  });

  const lockHint = root.querySelector('#fps-lock-hint');

  function tickHud(now) {
    requestAnimationFrame(tickHud);
    const u = getControlledUnit();
    const fps = !!u && camMode === 0;
    const ready = !!u && M.fpsInput() && !spawnOpen();
    if ((!fps || !ready) && lockCanvas) releaseLock();
    document.body.classList.toggle('smm-fps-active', fps);
    document.body.classList.toggle('smm-fps-hud-visible', fps && ready && hudEnabled);
    viewmodel.render(fps && ready ? u : null, now, shotTime, ads);
    if (!u || !ready) aiming = false;
    if (!u) menu.toggle(false);
    if (fps && ready) {
      const reloading = u.reload > 0 && u.rlMax > 0.1;
      if (reloading !== wasReloading) reloading ? sounds.reload(u) : sounds.ready(u);
      wasReloading = reloading;
      const act = u.state === 'act' && u.act && !u.act.A?.missile ? u.act : null;
      if (act && act !== lastAct) sounds.swing(u);
      lastAct = act;
    }
    if (!ready || !hudEnabled) {
      root.style.display = 'none';
      if (!u) hudUnit = null;
      return;
    }

    root.style.display = 'block';
    lockHint.textContent = fps && ready && !document.pointerLockElement ? '  •  CLICK TO AIM' : '';

    if (u !== hudUnit) {
      hudUnit = u;
      lastHp = u.hp;
      dmgFlash = 0;
      elHitm.classList.remove('show');
      showCamToast(CAM_MODES[camMode]);
    } else {
      if (u.hp < lastHp - 0.5) dmgFlash = Math.min(1, dmgFlash + 0.55);
      lastHp = u.hp;
    }

    const hpMax = u.hpMax || 100;
    const hpPct = clamp((u.hp / hpMax) * 100, 0, 100);
    const lowHpAlpha = hpPct < 35 ? ((35 - hpPct) / 35) * 0.72 : 0;
    dmgFlash = Math.max(0, dmgFlash - 0.04);
    elVig.style.opacity = String(clamp(Math.max(lowHpAlpha, dmgFlash), 0, 0.92));

    updateCompass(camMode === 2 ? u.face : yaw);

    const spd = Math.hypot(u.vx3 || 0, u.vz3 || 0);
    const spread = Math.round(clamp(spd * 2.2 + (u.rec || 0) * 12, 0, 22) * (1 - ads));
    elXhT.style.transform = `translateY(${-spread}px)`;
    elXhB.style.transform = `translateY(${spread}px)`;
    elXhL.style.transform = `translateX(${-spread}px)`;
    elXhR.style.transform = `translateX(${spread}px)`;

    elUName.textContent = (u.T && u.T.name) || (u.D && u.D.short) || 'SOLDIER';
    elHp.textContent = String(Math.max(0, Math.round(u.hp)));
    elHpBar.style.width = `${hpPct.toFixed(1)}%`;
    elHpBar.style.backgroundColor = hpPct > 55 ? '#ffffff' : hpPct > 28 ? '#f2b84b' : '#ff4b3e';

    const stam = typeof u.stamK === 'function' ? clamp(u.stamK() * 100, 0, 100) : 100;
    elStamBar.style.width = `${stam.toFixed(1)}%`;

    const morLabel = u.morS === 'broken' ? 'ROUTING' : u.morS === 'wavering' ? 'WAVERING' : u.chg ? 'CHARGING' : 'STEADY';
    elMor.textContent = morLabel;
    elMor.style.color = u.morS === 'broken' ? '#ff6b5f' : u.morS === 'wavering' ? '#ffd166' : u.chg ? '#ffb366' : '#d6f0b0';

    const equipped = weaponKind(u, M.Gt);
    elWpn.textContent = equipped === 'shield' ? 'SHIELD' :
      u.rng === M.Gt.baker ? 'BAKER RIFLE' :
      u.rng === M.Gt.flintlock ? 'FLINTLOCK PISTOL' : getWeaponLabel(u);
    const isReloading = u.reload > 0 && u.rlMax > 0.1;
    if (u.rng) {
      if (isReloading) {
        const pct = clamp((1 - u.reload / u.rlMax) * 100, 0, 100);
        elAmmo.textContent = 'RLD';
        elAmmoSub.textContent = `${u.reload.toFixed(1)}s`;
        elRldBar.style.width = `${pct.toFixed(1)}%`;
        elRldBar.style.backgroundColor = '#f2c96e';
      } else {
        const ammo = u.rng.free ? Math.max(0, u.mag ?? 0) : 1;
        elAmmo.textContent = String(ammo);
        elAmmoSub.textContent = ammo ? 'READY' : 'EMPTY';
        // a machine gun only fires once it has been set up, standing still
        if (u.mgTeam && !u.mgSet) elAmmoSub.textContent = 'STAND STILL TO SET UP';
        else if (u.emplG) elAmmoSub.textContent = 'MOUNTED GUN';
        elRldBar.style.width = '100%';
        elRldBar.style.backgroundColor = '#7ee08a';
      }
    } else {
      elAmmo.textContent = 'MELEE';
      elAmmoSub.textContent = '';
      elRldBar.style.width = '100%';
      elRldBar.style.backgroundColor = '#9eb4c8';
    }
  }

  requestAnimationFrame(tickHud);
  console.log(`[SMM-FirstPerson] v2.1.0 ready (SMMMods.v1 camera=${useOfficialCamera}, groundHeight=${useOfficialGround}, controlled=${useOfficialControlled}). Take a soldier with [F], then [V] cycles cameras.`);
}
