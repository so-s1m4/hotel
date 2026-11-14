import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {buildHair} from './character-hair.js';
import {createGlasses, openHairForGlasses, HEADWEAR} from './glasses.js';

function fixture(style, cache = new Map()) {
  const head = new THREE.Group(), hair = new THREE.Group(); head.add(hair);
  const material = (color, options = {}) => new THREE.MeshStandardMaterial({color, ...options});
  const part = (parent, geometry, mat, x, y, z) => { const mesh = new THREE.Mesh(geometry, mat); mesh.position.set(x, y, z); parent.add(mesh); return mesh; };
  const smooth = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };
  buildHair(hair, style, material(0x16151a), {part, smooth, material});
  return {head, hair, cache, material};
}
function fitted(style, cache) {
  const value = fixture(style, cache), owned = [];
  openHairForGlasses(value.hair, geometry => owned.push(geometry));
  value.glasses = createGlasses(value.hair, value.material(0x18161c), geometry => owned.push(geometry));
  value.head.add(value.glasses); value.owned = owned; return value;
}
function triangles(root) {
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert(), items = [];
  root.traverse(mesh => {
    if (!mesh.isMesh || !mesh.visible) return;
    const transform = new THREE.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld);
    const {position} = mesh.geometry.attributes, index = mesh.geometry.index, count = index ? index.count : position.count;
    for (let i = 0; i < count; i += 3) {
      const tri = new THREE.Triangle(...[0, 1, 2].map(k => new THREE.Vector3().fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(transform)));
      items.push({tri, box: new THREE.Box3().setFromPoints([tri.a, tri.b, tri.c])});
    }
  });
  return items;
}
function assertGeometryGap(glasses, obstacle, message) {
  const body = triangles(obstacle), frame = triangles(glasses);
  for (const {box} of frame) {
    const expanded = box.clone().expandByScalar(.001);
    for (const item of body) {
      if (expanded.intersectsBox(item.box)) assert.ok(!expanded.intersectsTriangle(item.tri), message);
    }
  }
}
function ringPoints() {
  const points = [];
  for (const side of [-1, 1]) for (let sample = 0; sample < 32; sample++) {
    const angle = sample / 32 * Math.PI * 2;
    points.push(new THREE.Vector3(side * .09 + Math.cos(angle) * .058, -.01 + Math.sin(angle) * .058, .278));
  }
  return points;
}
function hairOcclusions(head, hair, angle, points = ringPoints()) {
  head.updateWorldMatrix(true, true);
  const direction = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle)).transformDirection(head.matrixWorld);
  let blocked = 0;
  for (const point of points) {
    const world = point.clone().applyMatrix4(head.matrixWorld);
    const ray = new THREE.Raycaster(world.clone().addScaledVector(direction, 2), direction.clone().negate(), 0, 1.999);
    if (ray.intersectObject(hair, true).some(hit => hit.object.visible)) blocked++;
  }
  return blocked;
}

test('all eleven actual hair variants clear the constructed lens, bridge, and temple geometry', () => {
  for (let style = 0; style < 11; style++) {
    const {hair, glasses} = fitted(style);
    assert.equal(glasses.children.length, 5, 'two frames, two temples, and a connected bridge');
    assertGeometryGap(glasses, hair, `hair style ${style} intersects the eyewear`);
    glasses.traverse(mesh => { if (mesh.isMesh) { assert.equal(mesh.material.depthTest, true); assert.equal(mesh.material.depthWrite, true); assert.equal(mesh.renderOrder, 0); } });
  }
});

test('front, angled, and side views retain visible frames and expose the eyes', () => {
  for (let style = 0; style < 11; style++) {
    const {head, hair} = fitted(style);
    for (const angle of [0, -.8, .8, -Math.PI / 2, Math.PI / 2]) assert.equal(hairOcclusions(head, hair, angle), 0, `style ${style}, view ${angle}`);
    assert.equal(hairOcclusions(head, hair, 0, [new THREE.Vector3(-.09, -.01, .25), new THREE.Vector3(.09, -.01, .25)]), 0, `hair covers eyes for style ${style}`);
  }
  const old = fixture(8);
  const oldRing = ringPoints().map(p => p.setZ(.264));
  assert.ok(hairOcclusions(old.head, old.hair, 0, oldRing) > 0, 'control must reproduce the old afro obstruction');
});

test('hair fitting preserves shared caches and side/back silhouette', () => {
  const cache = new Map();
  for (let style = 0; style < 11; style++) fixture(style, cache);
  const snapshots = new Map([...cache].map(([key, geometry]) => [key, Array.from(geometry.attributes.position.array)]));
  for (let style = 0; style < 11; style++) {
    const original = fixture(style, cache), before = new THREE.Box3().setFromObject(original.hair);
    const value = fitted(style, cache), after = new THREE.Box3().setFromObject(value.hair);
    for (const [name, a, b] of [['left', before.min.x, after.min.x], ['right', before.max.x, after.max.x], ['top', before.max.y, after.max.y], ['back', before.min.z, after.min.z]]) assert.ok(Math.abs(a - b) < 1e-6, `style ${style}: ${name} silhouette changed`);
    assert.ok(value.owned.length >= 5, 'new geometry must be registered for disposal');
    assert.notEqual(value.hair.children[0].geometry, original.hair.children[0].geometry, 'a clipped cap must not mutate the shared original');
  }
  for (const [key, snapshot] of snapshots) assert.deepEqual(Array.from(cache.get(key).attributes.position.array), snapshot, `${key} cache was changed`);
});

test('head animation and lying/reading transforms keep eyewear attached and clear', () => {
  for (const style of [1, 3, 4, 8]) {
    const {head, hair, glasses} = fitted(style);
    for (const rotation of [[0, .12, 0], [-Math.PI / 2, .2, 0], [.25, Math.PI, .02]]) {
      head.position.set(3, 2, -4); head.rotation.set(...rotation); head.scale.set(1, 1.018, 1);
      assert.equal(glasses.parent, head);
      for (const angle of [0, -.7, .7]) assert.equal(hairOcclusions(head, hair, angle), 0);
    }
  }
});

test('raised helmet and housekeeping band clear the upper frames without overlays', () => {
  for (const headwear of ['helmet', 'headband']) {
    const {head, hair, glasses, material} = fitted(8), accessory = new THREE.Group(); head.add(accessory);
    if (headwear === 'helmet') {
      hair.visible = false;
      const cap = new THREE.Mesh(new THREE.SphereGeometry(.26 * 1.12, 28, 16, 0, Math.PI * 2, 0, Math.PI * .5), material(0xffd23f));
      cap.position.y = HEADWEAR.helmetY; cap.scale.y = HEADWEAR.helmetScaleY; accessory.add(cap);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(.26 * 1.25, .26 * 1.25, .03, 28), material(0xffd23f)); brim.position.set(0, HEADWEAR.helmetY, .03); accessory.add(brim);
      assert.ok(HEADWEAR.helmetY + .26 * 1.12 * HEADWEAR.helmetScaleY < .323, 'helmet top silhouette should stay near its original height');
    } else {
      const band = new THREE.Mesh(new THREE.TorusGeometry(.26 * 1.01, .022, 8, 32), material(0xffffff)); band.position.y = HEADWEAR.headbandY; band.rotation.x = Math.PI / 2 - .25; accessory.add(band);
    }
    assertGeometryGap(glasses, accessory, `${headwear} intersects glasses`);
    for (const angle of [0, -.8, .8]) assert.equal(hairOcclusions(head, accessory, angle), 0, `${headwear} obscures frames`);
  }
});
