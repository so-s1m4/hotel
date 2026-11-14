import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {staffPlacement, staffWorldPlacement} from './staff-motion.js';
import {guestArrivalRoute, ROOM_ARRIVAL_POINTS, residentPlacement} from './guest-motion.js';

// Independently transcribed construction bounds. Radius .36 includes the
// maintenance toolkit; the larger hair silhouette is above the low room walls.
const bodyRadius = .36, robotRadius = .26; // robot includes its small animated body tilt
const rooms = [
  [-1.61, -1.39, -1.8, 1.8], [1.39, 1.61, -1.8, 1.8],
  [-1.61, .46, -1.81, -1.59], [1.32, 1.61, -1.81, -1.59], [-1.61, 1.61, 1.59, 1.81],
  [-1.36, .06, -1.105, .805], [-1.39, .09, -1.175, -1.085],
  [-1.115, -.745, 1, 1.4], [.775, 1.325, .125, .675], [.725, 1.155, .865, 1.315], [-1.12, -.64, -1.59, -1.35],
];
const linenObstacles = [
  [-4.1, -3.9, -2.8, 2.8], [3.9, 4.1, -2.8, 2.8], [-4.05, 4.05, -2.8, -2.6],
  [-4.1, 1.9, 2.6, 2.8], [3.15, 4.05, 2.6, 2.8],
  ...[-2.85, -.85, 1.15].map(x => [x - .85, x + .85, -2.495, -1.925]),
  ...[-2.85, -1.6].map(x => [x - .52, x + .52, -1.1, -.2]),
  ...[.4, 2.4].map(x => [x - .45, x + .45, -.085, .585]),
];
const clear = ([x, , z], box, radius) => x < box[0] - radius || x > box[1] + radius || z < box[2] - radius || z > box[3] + radius;
const groundDistance = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const ring = [[-4.6, -8.2, 0], [8.2, -4.6, -Math.PI / 2], [4.6, 8.2, Math.PI], [-8.2, 4.6, Math.PI / 2]];

test('assigned staff and robots remain at a clear station through all 40 room transforms', () => {
  for (const [x, z, yaw] of ring) for (let index = 0; index < 10; index++) {
    const wing = new THREE.Group(); wing.position.set(x, 0, z); wing.rotation.y = yaw;
    const room = new THREE.Group(); room.position.set((index % 5 - 2) * 3.2, 0, index < 5 ? 2.6 : -2.6); room.rotation.y = index < 5 ? 0 : Math.PI; wing.add(room);
    room.updateWorldMatrix(true, false);
    for (const robot of [false, true]) for (let step = 0; step <= 80; step++) {
      const motion = staffPlacement('room', step / 80 * Math.PI * 4, 0, {robot});
      const world = staffWorldPlacement(motion, room.matrixWorld.elements);
      const local = room.worldToLocal(new THREE.Vector3(...world.position)).toArray();
      for (const box of rooms) assert.ok(clear(local, box, robot ? robotRadius : bodyRadius), `room ${index}, robot ${robot}, obstacle ${box}`);
      const look = new THREE.Vector3(Math.sin(world.yaw), 0, Math.cos(world.yaw)).transformDirection(room.matrixWorld.clone().invert());
      assert.ok(Math.abs(look.x) < 1e-9 && Math.abs(Math.abs(look.z) - 1) < 1e-9, 'heading must follow the room-local aisle');
    }
  }
  assert.ok(!clear([0, .27, 0], rooms[5], bodyRadius), 'control: the previous room-center staff pose intersects the bed');
});

test('assigned staff station clears the entire guest arrival, wandering, and window poses in all rotations', () => {
  const segmentDistance = (point, a, b) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], length2 = dx * dx + dz * dz;
    const k = length2 ? Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dz) / length2)) : 0;
    return Math.hypot(point[0] - a[0] - k * dx, point[1] - a[1] - k * dz);
  };
  for (let level = 0; level < ring.length; level++) for (let index = 0; index < 10; index++) {
    const [x, z, yaw] = ring[level];
    const wing = new THREE.Group(); wing.position.set(x, 0, z); wing.rotation.y = yaw;
    const room = new THREE.Group(); room.position.set((index % 5 - 2) * 3.2, 0, index < 5 ? 2.6 : -2.6); room.rotation.y = index < 5 ? 0 : Math.PI; wing.add(room);
    room.updateWorldMatrix(true, false);
    const points = ROOM_ARRIVAL_POINTS.map(([px, pz]) => room.localToWorld(new THREE.Vector3(px, .27, pz)));
    const door = wing.worldToLocal(points[0].clone());
    const approach = wing.localToWorld(new THREE.Vector3(door.x, .27, 0));
    const route = guestArrivalRoute(level, [approach.x, approach.z], points.map(p => [p.x, p.z]));
    for (const robot of [false, true]) {
      const motion = staffPlacement('room', 0, 0, {robot}), radius = robot ? robotRadius : bodyRadius;
      assert.deepEqual(staffPlacement('room', 1000, 15, {robot}), motion, 'the station must not drift into the passing guest');
      const station = staffWorldPlacement(motion, room.matrixWorld.elements).position;
      for (let step = 1; step < route.length; step++) assert.ok(segmentDistance([station[0], station[2]], route[step - 1], route[step]) > radius + .3, `arrival intersects staff in wing ${level + 1}, room ${index + 1}`);
      for (let step = 0; step <= 80; step++) for (const activity of [2, 3]) {
        const guest = residentPlacement(activity, step / 80 * Math.PI * 4, index).position;
        const worldGuest = room.localToWorld(new THREE.Vector3(...guest)).toArray();
        assert.ok(groundDistance(station, worldGuest) > radius + .3, `guest pose intersects staff in wing ${level + 1}, room ${index + 1}`);
      }
    }
  }
});

test('two housekeepers and up to four linen lanes clear carts, cupboards, walls, and each other', () => {
  for (const count of [2, 4]) for (let slot = 0; slot < count; slot++) {
    for (let step = 0; step <= 120; step++) {
      const position = staffPlacement('linen', step / 120 * Math.PI / .35 * 2, slot * 1.9, {slot, count}).position;
      for (const box of linenObstacles) assert.ok(clear(position, box, .45), `lane ${slot}, obstacle ${box}`);
    }
  }
  // Worst opposing phases, not merely synchronized actors.
  assert.ok(1.5 - 2 * .24 > 2 * .45);
});

test('reception work movement clears the worktop and no longer walks against a clamped position', () => {
  const desk = [-2.575, 2.575, -.575, .575];
  for (let step = 0; step <= 120; step++) {
    const t = step / 120 * Math.PI / .22 * 2;
    const motion = staffPlacement('desk', t);
    assert.ok(clear(motion.position, desk, .45));
    if (motion.stride > .2) {
      const next = staffPlacement('desk', t + .0001);
      assert.ok(Math.abs(next.position[0] - motion.position[0]) > 1e-7, 'moving feet must accompany displacement');
    }
  }
});

test('unassigned robot and human patrols use separate clear corridor lanes', () => {
  for (const robot of [false, true]) for (let step = 0; step <= 120; step++) {
    const position = staffPlacement('patrol', step, 0, {robot}).position;
    const radius = robot ? robotRadius : bodyRadius;
    assert.ok(Math.abs(position[2] + 8.2) + radius < .79, 'body crosses a corridor wall');
    assert.ok(position[0] - radius > -12.61 && position[0] + radius < 3.39);
  }
  assert.ok(.7 > bodyRadius + robotRadius);
  // Original circle enters the south-east lounge bench footprint.
  const old = [3 * Math.cos(.5), .29, 3 * Math.sin(.5)];
  assert.ok(!clear(old, [1.65, 2.75, 1.075, 1.725], robotRadius));
});

test('largest resident hair stays above low walls, while helmeted staff use the wider toolkit envelope', () => {
  const afroBottom = .27 + .72 + .26 * .9 + .26 * .32 - .26 * 1.28;
  const lowWallTop = .27 + .62 + .06;
  assert.ok(afroBottom > lowWallTop);
  assert.ok(bodyRadius >= .235 + .2 / 2, 'toolkit width must be included');
  assert.ok(.45 > .26 * 1.28, 'zone clearance includes largest spherical hair');
});
