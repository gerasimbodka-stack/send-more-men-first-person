// What the fight feels like from inside: synthesized sounds, the "hit from there" marker, settings.
const DEFAULTS = { sensitivity: 1, fov: 72, invertY: false, volume: 0.6, bob: 1, soldiers: true };
const STORE = 'smm-fps-settings';

export function loadSettings() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(STORE) || '{}') };
  } catch {
    return { ...DEFAULTS };
  }
}

// The game's own recorded samples, played at the player's head so they are close and loud.
const SHOTS = [
  [/mosin/, 'mosin'], [/k98|kar/, 'k98'], [/springfield/, 'springfield'], [/garand/, 'garand'], [/svt/, 'svt40'],
  [/ppsh/, 'ppsh'], [/mp40/, 'mp40'], [/thompson/, 'thompson'], [/stg/, 'stg44'], [/bar\b/, 'bar'],
  [/mg42/, 'mg42'], [/1919/, 'm1919'], [/pkm/, 'pkm'], [/shotgun/, 'shotgun'], [/sniper/, 'sniper'],
  [/beam|laser|plasma/, 'beam'], [/ray/, 'ray'], [/lmg|machine/, 'lmg'], [/pistol|flintlock|revolver/, 'pistol'],
  [/bow|arrow/, 'bow'], [/musket|baker|ball/, 'musket'],
];

export function createSounds(M, settings) {
  function play(name, unit, volume, rate = 1) {
    if (!settings.volume || !unit) return;
    M.play?.(name, unit.x, unit.y + 1.4, unit.z, volume * settings.volume * 2, rate);
  }

  return {
    shot(unit, kind) {
      if (kind === 'jav') return play('whoosh', unit, 1.1, 0.75);
      if (kind === 'arrow') return play('bow', unit, 1.2);
      const what = [unit.missile, unit.rng?.name, unit.rng?.sound, unit.T?.ranged].filter(Boolean).join(' ').toLowerCase();
      const name = SHOTS.find(([pattern]) => pattern.test(what))?.[1] || 'rifle';
      play(name, unit, 1.2);
    },
    reload(unit) { play('bolt', unit, 0.9); },
    ready(unit) { play('gear_drop', unit, 0.35, 1.5); },
    swing(unit) { play('whoosh', unit, 1, 0.9); },
    hit(unit, armoured) { play(armoured ? 'mail' : 'flesh', unit, 1); },
    kill(unit) { play('body_fall', unit, 1); },
    hurt(unit) {
      play('pain', unit, 0.9);
      play('flesh', unit, 0.8, 0.8);
    },
    blocked(unit) { play('shield_hit', unit, 1); },
    step(unit) { play('footstep', unit, 0.45); },
  };
}

export function createDamageMarker() {
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;left:50%;top:50%;width:220px;height:220px;margin:-110px;border-radius:50%;' +
    'pointer-events:none;z-index:9301;opacity:0;transition:opacity .5s ease-in;' +
    'background:conic-gradient(from -28deg,rgba(255,60,45,.95) 56deg,transparent 0);' +
    '-webkit-mask:radial-gradient(circle,transparent 62%,#000 64%,#000 70%,transparent 72%)';
  document.body.appendChild(el);
  let timer = null;
  return {
    // bearing: 0 = straight ahead, positive = to the right, radians
    show(bearing) {
      el.style.transition = 'none';
      el.style.transform = `rotate(${bearing}rad)`;
      el.style.opacity = '1';
      clearTimeout(timer);
      timer = setTimeout(() => {
        el.style.transition = 'opacity .5s ease-in';
        el.style.opacity = '0';
      }, 500);
    },
  };
}

export function createMenu(settings) {
  const rows = [
    ['sensitivity', 'MOUSE SENSITIVITY', 0.3, 3, 0.1],
    ['fov', 'FIELD OF VIEW', 55, 100, 1],
    ['volume', 'MOD SOUNDS', 0, 1, 0.05],
    ['bob', 'CAMERA BOB', 0, 2, 0.1],
    ['invertY', 'INVERT MOUSE Y'],
    ['soldiers', '3D SOLDIERS'],
  ];
  const el = document.createElement('div');
  el.id = 'smm-fps-menu';
  el.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:9400;display:none;' +
    'background:rgba(10,14,20,.94);border-left:3px solid #f2c96e;padding:16px 20px;color:#f4f6f8;' +
    'font:600 12px "Segoe UI",system-ui,sans-serif;letter-spacing:.8px;min-width:320px';
  el.innerHTML = '<div style="color:#f2c96e;margin-bottom:10px">FIRST-PERSON SETTINGS · [ALT+O] CLOSE</div>' +
    rows.map(([key, label, min, max, step]) => `<label style="display:flex;justify-content:space-between;gap:14px;margin:8px 0">
      <span>${label}</span>${min === undefined
        ? `<input type="checkbox" data-key="${key}" ${settings[key] ? 'checked' : ''}>`
        : `<input type="range" data-key="${key}" min="${min}" max="${max}" step="${step}" value="${settings[key]}">`}</label>`).join('');
  document.body.appendChild(el);
  el.addEventListener('input', event => {
    const input = event.target;
    settings[input.dataset.key] = input.type === 'checkbox' ? input.checked : Number(input.value);
    localStorage.setItem(STORE, JSON.stringify(settings));
  });
  return {
    get open() { return el.style.display !== 'none'; },
    toggle(open = el.style.display === 'none') { el.style.display = open ? 'block' : 'none'; },
  };
}
