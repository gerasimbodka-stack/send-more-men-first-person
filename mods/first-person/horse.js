// A blocky horse in the style of the soldiers. Units are game pixels, x forward, y up from the ground.
import * as THREE from 'three';

const COATS = ['#6b4226', '#3b2a20', '#8a5a33', '#b9a894', '#2a2320', '#7a3f22'];
const FACES = [.86, .7, 1.08, .55, .95, .76]; // +x -x +y -y +z -z

function shape(list) {
  const position = [], color = [];
  const base = new THREE.Color();
  for (const [w, h, d, x, y, z, hex] of list) {
    const geo = new THREE.BoxGeometry(w, h, d).toNonIndexed();
    const p = geo.attributes.position;
    base.set(hex);
    for (let i = 0; i < p.count; i++) {
      position.push(p.getX(i) + x, p.getY(i) + y, p.getZ(i) + z);
      const light = FACES[Math.floor(i / 6)];
      color.push(base.r * light, base.g * light, base.b * light);
    }
    geo.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  return out;
}

// parts: body (neck, head, tail, saddle) and one leg, hung from its top
export function horseParts(index) {
  const coat = COATS[index % COATS.length], dark = '#1c1410';
  return {
    body: shape([
      [24, 9, 9, 0, 16.5, 0, coat],
      [6, 12, 6, 12, 22, 0, coat], [8, 6, 5.4, 16, 29, 0, coat], [4, 4, 4.6, 21, 27.5, 0, coat],
      [1.4, 3, 1.4, 14.5, 33, 1.6, coat], [1.4, 3, 1.4, 14.5, 33, -1.6, coat],
      [1, 1.6, .6, 18, 30, 2.8, dark], [1, 1.6, .6, 18, 30, -2.8, dark],
      [2, 13, 2, 9, 25, 0, dark], [3, 11, 3, -13.5, 16, 0, dark],
      [10, 2.4, 10, -1, 21.6, 0, '#4a2c1a'], [2, 6, 10.4, -1, 18.5, 0, '#8a2a22'],
    ]),
    leg: shape([[3.2, 8, 3.2, 0, -4, 0, coat], [2.6, 6, 2.6, 0, -10, 0, coat], [3.2, 2, 3.2, .3, -12.6, 0, dark]]),
  };
}
export const HORSE_LEGS = [[9, 2.8, 0], [9, -2.8, .5], [-9, 2.8, .25], [-9, -2.8, .75]]; // x, z, phase
