import * as THREE from 'three';

// Shared by the scene and geometry-only accessory checks.
export function buildHair(head, style, mat, {radius: R = .26, part, smooth, material}) {
  const capGeo = (k, cut) => smooth(`hair-cap:${k}:${cut}`, () => new THREE.SphereGeometry(R * k, 32, 20, 0, Math.PI * 2, 0, Math.PI * cut));
  const blade = (x, y, z, rx, rz, len, w = .26) => { const b = part(head, smooth(`hair-blade:${len}:${w}`, () => new THREE.ConeGeometry(R * w, len, 5)), mat, x, y, z); b.rotation.set(rx, 0, rz); b.scale.z = .55; return b; };
  const ball = (r, x, y, z) => part(head, smooth(`hair-ball:${r}`, () => new THREE.SphereGeometry(r, 24, 16)), mat, x, y, z);
  if (style !== 6 && style !== 10) { const cap = part(head, capGeo(1.06, .58), mat, 0, R * .1, -R * .04); cap.scale.set(1.03, 1.02, 1.05); }
  if (style === 0) for (let k = -2; k <= 2; k++) blade(k * R * .3, R * .48, R * .82, 2.45, k * .14, R * .5);                 // straight fringe
  if (style === 1) { const back = part(head, smooth('hair-long', () => new THREE.CapsuleGeometry(R * .82, R * .7, 8, 18)), mat, 0, -R * .45, -R * .42); back.scale.set(1.05, 1, .55); } // long
  if (style === 2) for (let k = 0; k < 7; k++) { const a = -1.2 + k * .4; blade(Math.sin(a) * R * .9, R * .78, -Math.cos(a) * R * .35, -.45 - Math.cos(a) * .35, -Math.sin(a) * .9, R * .62); } // spiky
  if (style === 3) { for (let k = -2; k <= 2; k++) blade(k * R * .3, R * .48, R * .82, 2.45, k * .14, R * .45); const tail = part(head, smooth('hair-tail', () => new THREE.CapsuleGeometry(R * .28, R * .7, 6, 12)), mat, 0, -R * .2, -R * 1.02); tail.rotation.x = .5; } // ponytail
  if (style === 4) { const bob = part(head, capGeo(1.1, .74), mat, 0, R * .02, -R * .05); bob.scale.set(1.04, 1.05, 1.04); } // bob
  if (style === 5) { for (const side of [-1, 1]) blade(side * R * .72, R * .25, R * .55, 2.75, side * .4, R * .7); blade(0, R * 1.08, R * .1, -.35, 0, R * .45); } // side-swept + ahoge
  if (style === 6) { const buzz = part(head, capGeo(1.015, .55), mat, 0, R * .05, 0); buzz.scale.set(1, 1, 1.02); } // buzz cut
  if (style === 7) { for (const side of [-1, 1]) ball(R * .36, side * R * .72, R * .78, -R * .15); } // twin buns
  if (style === 8) { const fro = ball(R * 1.28, 0, R * .32, -R * .12); fro.scale.set(1, .92, 1); } // afro
  if (style === 9) { for (const side of [-1, 1]) blade(side * R * .45, R * .2, R * .8, 2.9, side * .55, R * .9, .32); } // middle-part curtains
  if (style === 10) { const hat = part(head, capGeo(1.1, .5), material(0x3d5a80, { roughness: .8 }), 0, R * .16, 0); hat.scale.set(1, 1.05, 1); const rim = part(head, smooth('beanie-rim', () => new THREE.TorusGeometry(R * 1.02, R * .12, 10, 32)), material(0x3d5a80, { roughness: .8 }), 0, R * .3, 0); rim.rotation.x = Math.PI / 2; ball(R * .2, 0, R * 1.2, 0).material = material(0xf4f1ec); } // beanie
}
