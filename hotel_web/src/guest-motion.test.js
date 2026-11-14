import {test} from 'node:test';
import assert from 'node:assert/strict';
import {guestArrivalRoute, arrivalWaitingYaw, residentPlacement, ROOM_ARRIVAL_POINTS, WALKWAY_EDGE, WALKWAY_WIDTH, ENTRANCE_WALKWAY} from './guest-motion.js';
import {guestJourneyRoute, createGuestJourney} from './guest-journey.js';

// Independent scene footprints, including wall caps and furniture. Sweeping a
// 0.6-wide body tests usable clearance rather than just a point on a line.
const radius = .3;
const wings = [[-4.6, -8.2, 0], [8.2, -4.6, -Math.PI / 2], [4.6, 8.2, Math.PI], [-8.2, 4.6, Math.PI / 2]];
const roomObstacles = [
  [-1.61, -1.39, -1.8, 1.8], [1.39, 1.61, -1.8, 1.8],
  [-1.61, .46, -1.81, -1.59], [1.32, 1.61, -1.81, -1.59], [-1.61, 1.61, 1.59, 1.81],
  [-1.36, .06, -1.105, .805], // bed frame
  [-1.39, .09, -1.175, -1.085], // headboard
  [-1.115, -.745, 1, 1.4], // low cabinet, now at the foot
  [.775, 1.325, .125, .675], // writing table (legs inside this footprint)
  [.725, 1.155, .865, 1.315], // chair and its back
  [-1.12, -.64, -1.59, -1.35], // luggage
];
const lobbyObstacles = [
  [-8.575, -3.425, 15.625, 16.775], // reception worktop
  [-1.29, 1.29, -1.85, -1], [-1.29, 1.29, 1, 1.85], // sofas
  [-.7, .7, -.7, .7], // coffee table; bounding square is conservative
  [-2.75, -1.65, -1.725, -1.075], [1.65, 2.75, 1.075, 1.725],
  [3.5, 3.7, 14, 19.6], [11.5, 11.7, 14, 19.6], [3.55, 11.65, 14, 14.2],
  [3.5, 9.5, 19.4, 19.6], [10.75, 11.65, 19.4, 19.6], // housekeeping walls
];

function transform([x, z], [tx, tz, angle]) {
  return [tx + x * Math.cos(angle) + z * Math.sin(angle), tz - x * Math.sin(angle) + z * Math.cos(angle)];
}
function inverse([x, z], [tx, tz, angle]) { return transform([x - tx, z - tz], [0, 0, -angle]); }
function roomTransform(wing, index, point) {
  return transform(transform(point, [(index % 5 - 2) * 3.2, index < 5 ? 2.6 : -2.6, index < 5 ? 0 : Math.PI]), wings[wing]);
}
function roomInverse(wing, index, point) {
  return inverse(inverse(point, wings[wing]), [(index % 5 - 2) * 3.2, index < 5 ? 2.6 : -2.6, index < 5 ? 0 : Math.PI]);
}
function intersects(a, b, box, clearance = radius) {
  let low = 0, high = 1;
  for (let axis = 0; axis < 2; axis++) {
    const min = box[axis * 2] - clearance, max = box[axis * 2 + 1] + clearance;
    const delta = b[axis] - a[axis];
    if (Math.abs(delta) < 1e-10) {
      if (a[axis] < min || a[axis] > max) return false;
    } else {
      const t0 = (min - a[axis]) / delta, t1 = (max - a[axis]) / delta;
      low = Math.max(low, Math.min(t0, t1)); high = Math.min(high, Math.max(t0, t1));
      if (low > high) return false;
    }
  }
  return true;
}
function routeFor(wing, index) {
  const roomPoints = ROOM_ARRIVAL_POINTS.map(point => roomTransform(wing, index, point));
  const doorInWing = inverse(roomPoints[0], wings[wing]);
  return guestArrivalRoute(wing, transform([doorInWing[0], 0], wings[wing]), roomPoints);
}
function assertClearSegment(a, b, label) {
  for (const box of lobbyObstacles) assert.ok(!intersects(a, b, box), `${label}: shared obstacle ${box}`);
  for (let wing = 0; wing < 4; wing++) for (let room = 0; room < 10; room++) {
    const from = roomInverse(wing, room, a), to = roomInverse(wing, room, b);
    for (const box of roomObstacles) assert.ok(!intersects(from, to, box), `${label}: wing ${wing + 1}, room ${room + 1}, obstacle ${box}`);
  }
}

test('all 40 arrival routes clear reception, unrelated rooms, walls, and target furniture with body width', () => {
  for (let wing = 0; wing < 4; wing++) for (let room = 0; room < 10; room++) {
    const route = routeFor(wing, room);
    for (let step = 1; step < route.length; step++) assertClearSegment(route[step - 1], route[step], `${wing}/${room}/${step}`);
    const endpoint = roomInverse(wing, room, route.at(-1));
    const [x, , z] = residentPlacement(2, 0, room).position;
    assert.ok(Math.hypot(endpoint[0] - x, endpoint[1] - z) < 1e-10, 'arrival must end at its next standing pose');
  }
});

test('waiting guests face the reception desk through every wing and front/back room transform', () => {
  for (let wing = 0; wing < 4; wing++) for (const room of [0, 5]) {
    const start = roomInverse(wing, room, [-6, 18]);
    const desk = roomInverse(wing, room, [-6, 16.2]);
    const yaw = arrivalWaitingYaw(start, desk);
    const direction = transform([Math.sin(yaw), Math.cos(yaw)], [0, 0, wings[wing][2] + (room < 5 ? 0 : Math.PI)]);
    assert.ok(Math.abs(direction[0]) < 1e-10 && Math.abs(direction[1] + 1) < 1e-10, `wing ${wing + 1}, room ${room + 1} faces away from reception`);
  }
});

test('all 40 arrival and departure journeys clear furniture and include the entrance path and reception stop', () => {
  for (let wing = 0; wing < 4; wing++) for (let room = 0; room < 10; room++) {
    const arrival = routeFor(wing, room);
    for (const kind of ['arrival', 'departure']) {
      const route = guestJourneyRoute(kind, arrival);
      assert.deepEqual(route.points[route.receptionIndex], [-6, 18]);
      assert.deepEqual(kind === 'arrival' ? route.points[0] : route.points.at(-1), [-6, 24]);
      for (let step = 1; step < route.points.length; step++) {
        assertClearSegment(route.points[step - 1], route.points[step], `${kind}/${wing}/${room}/${step}`);
      }
      const journey = createGuestJourney({kind, ...route, startedAt: 0, waitYaw: Math.PI});
      assert.ok(journey.duration < 45000, 'each illustration is bounded, with no event backlog');
    }
  }
  // The added segment retains body clearance and joins the lobby without a
  // gap or the old .2m vertical drop that left walking guests suspended.
  const entry = ENTRANCE_WALKWAY;
  assert.ok(-6 - radius >= entry.x - entry.width / 2 && -6 + radius <= entry.x + entry.width / 2);
  assert.ok(24 + radius < entry.z + entry.depth / 2);
  assert.ok(entry.z - entry.depth / 2 < 20.3, 'entry must overlap the lobby stone edge');
  assert.ok(Math.abs(entry.y + entry.height / 2 - (.215 + .027 / 2)) < 1e-10, 'entry must meet the lobby stone surface');
});

test('routes stay on the raised promenade, lobby, or wing floors', () => {
  const e = WALKWAY_EDGE, half = WALKWAY_WIDTH / 2;
  const supported = point => {
    const [x, z] = point;
    const entry = ENTRANCE_WALKWAY;
    if (Math.abs(x - entry.x) <= entry.width / 2 && Math.abs(z - entry.z) <= entry.depth / 2) return true;
    if (Math.abs(x) <= 13.5 && z >= 13 && z <= 20.6) return true;
    if (Math.abs(x) <= e + half && Math.abs(z) <= e + half && (Math.abs(x) >= e - half || Math.abs(z) >= e - half)) return true;
    return wings.some(wing => { const [wx, wz] = inverse(point, wing); return Math.abs(wx) <= 8.225 + 1e-10 && Math.abs(wz) <= 4.6 + 1e-10; });
  };
  // The promenade fits the existing plinth and meets each open corridor end.
  assert.ok(e + half <= 14);
  assert.ok(e - half <= 12.825);
  for (let wing = 0; wing < 4; wing++) for (let room = 0; room < 10; room++) {
    const route = guestJourneyRoute('arrival', routeFor(wing, room)).points;
    for (let step = 1; step < route.length; step++) {
      const a = route[step - 1], b = route[step];
      const count = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / .01);
      for (let sample = 0; sample <= count; sample++) {
        const k = sample / Math.max(1, count), point = a.map((value, axis) => value + (b[axis] - value) * k);
        assert.ok(supported(point), `unsupported route point ${point}`);
      }
    }
  }
});

test('clearance controls detect the original desk shortcut and in-room table crossing', () => {
  assert.ok(intersects([-6, 18], [-6, 13.3], lobbyObstacles[0]));
  assert.ok(intersects([.75, .3], [.75, .3], roomObstacles[8]));
  // The old central shortcut crosses the actual south-wing room geometry.
  assert.ok(Array.from({length: 10}, (_, room) => roomObstacles.some(box => intersects(roomInverse(2, room, [0, 13.3]), roomInverse(2, room, [0, 0]), box))).some(Boolean));
});

test('all wandering phases use the clear aisle, including turnaround positions', () => {
  for (let seed = 0; seed < 40; seed++) for (let step = 0; step <= 240; step++) {
    const pose = residentPlacement(3, step / 240 * Math.PI * 4, seed);
    const point = [pose.position[0], pose.position[2]];
    assert.ok(pose.position.every(Number.isFinite));
    for (const box of roomObstacles) assert.ok(!intersects(point, point, box), `seed ${seed}, step ${step}, obstacle ${box}`);
  }
});

test('sleeping head and body fit the mattress rather than extending past the headboard', () => {
  const [x, y, z] = residentPlacement(0, 0, 0).position;
  // Largest hair cap plus breathing stretch, transformed by the actual lying
  // rig rotation. Mattress bounds are independent construction dimensions.
  for (const breathing of [.982, 1.018]) {
    const headZ = z - (.72 + .26 * .9 + .26 * .32) * breathing;
    assert.ok(headZ - .26 * 1.28 > -1.075 && headZ + .26 * 1.28 < .775);
    assert.ok(x - .26 * 1.28 > -1.335 && x + .26 * 1.28 < .035);
  }
  assert.ok(y - .18 >= .795 - 1e-10, 'body rests above the blanket');
  assert.ok(z + .12 < .775, 'feet remain on the mattress');
});

test('arrival routes reject invalid geometry instead of producing NaN animation positions', () => {
  assert.throws(() => guestArrivalRoute(-1, [0, 0], []), RangeError);
  assert.throws(() => guestArrivalRoute(4, [0, 0], []), RangeError);
  assert.throws(() => guestArrivalRoute(0, [NaN, 0], []), TypeError);
});
