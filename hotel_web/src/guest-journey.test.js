import test from 'node:test';
import assert from 'node:assert/strict';
import {observedGuestTransition, journeyApplies, guestJourneyRoute, createGuestJourney, sampleGuestJourney} from './guest-journey.js';
import {createSceneClock, illustrationRate} from './scene-clock.js';
import {arrivalProgress} from './arrival-progress.js';

const arrivalRoute = [[-6, 18], [-9.3, 18], [-9.3, 13.4], [-13.4, 13.4]];
const makeJourney = (kind, startedAt = 0) => createGuestJourney({kind,
  ...guestJourneyRoute(kind, arrivalRoute), startedAt, waitYaw: Math.PI, bookingId: 'booking1'});
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);

test('only observed vacant/occupied edges produce arrival or departure', () => {
  const expected = {'vacant:occupied': 'arrival', 'occupied:vacant': 'departure'};
  for (const before of [undefined, 'unknown', 'vacant', 'occupied']) {
    for (const after of [undefined, 'unknown', 'vacant', 'occupied']) {
      assert.equal(observedGuestTransition({occupancy: before}, {occupancy: after}), expected[`${before}:${after}`] || null);
    }
  }
  assert.equal(observedGuestTransition(undefined, {occupancy: 'occupied'}), null);
  assert.equal(observedGuestTransition({occupancy: 'occupied', current_booking_id: 'old'},
    {occupancy: 'occupied', current_booking_id: 'new'}), null, 'a skipped turnover cannot invent two observed events');
});

test('arrival approaches reception, faces the desk for an interaction, then reaches the room', () => {
  const journey = makeJourney('arrival', 1000);
  assert.deepEqual(sampleGuestJourney(journey, 1000).position, [-6, 24]);
  assert.equal(sampleGuestJourney(journey, 2000).phase, 'walking');
  const atDesk = sampleGuestJourney(journey, 3400);
  assert.deepEqual(atDesk.position, [-6, 18]);
  assert.equal(atDesk.phase, 'reception');
  assert.equal(atDesk.moving, false);
  assert.equal(atDesk.yaw, Math.PI);
  assert.equal(sampleGuestJourney(journey, 4999).phase, 'reception');
  assert.equal(sampleGuestJourney(journey, 5000).phase, 'walking');
  const complete = sampleGuestJourney(journey, 1000 + journey.duration);
  assert.deepEqual(complete.position, arrivalRoute.at(-1));
  assert.equal(complete.finished, true);
});

test('departure reverses the clear room route, checks out at reception, then exits', () => {
  const journey = makeJourney('departure');
  assert.deepEqual(sampleGuestJourney(journey, 0).position, arrivalRoute.at(-1));
  const deskAt = journey.receptionDistance / 2.5 * 1000;
  const atDesk = sampleGuestJourney(journey, deskAt + 800);
  assert.deepEqual(atDesk.position, [-6, 18]);
  assert.equal(atDesk.phase, 'reception');
  assert.equal(atDesk.yaw, Math.PI);
  const leaving = sampleGuestJourney(journey, deskAt + 2000);
  assert.equal(leaving.phase, 'walking');
  assert.equal(leaving.yaw, 0);
  assert.deepEqual(sampleGuestJourney(journey, journey.duration).position, [-6, 24]);
  assert.equal(sampleGuestJourney(journey, journey.duration).finished, true);
});

test('a late historical frame starts a visible journey at observation time rather than instantly completing', () => {
  let now = 0;
  const clock = createSceneClock({now: () => now});
  clock.update({timeMs: 0, historical: true, speed: 3600, reason: 'load'});
  now = 200;
  clock.update({timeMs: 720000, historical: true, speed: 3600});
  const journey = makeJourney('arrival', clock.timeMs());
  // Reproduces the old source-timestamp failure on a delayed sampled frame.
  assert.equal(arrivalProgress(0, clock.state().sourceTimeMs, journey.length).fraction, 1);
  assert.deepEqual(sampleGuestJourney(journey, clock.timeMs()).position, [-6, 24]);
  assert.equal(sampleGuestJourney(journey, clock.timeMs()).finished, false);
  now += 100;
  assert.equal(sampleGuestJourney(journey, clock.timeMs()).finished, false);
  assert.equal(clock.state().sourceTimeMs, 720000, 'illustration must not advance authoritative source time');
});

test('pause freezes a journey and speed changes continue from the same point at the bounded visual rate', () => {
  let now = 0;
  const clock = createSceneClock({now: () => now});
  clock.update({timeMs: 0, historical: true, speed: 60, reason: 'load'});
  const journey = makeJourney('arrival', clock.timeMs());
  now = 200;
  clock.update({timeMs: 12000, historical: true, speed: 60, playing: false, reason: 'pause'});
  const paused = sampleGuestJourney(journey, clock.timeMs());
  now = 100000;
  assert.deepEqual(sampleGuestJourney(journey, clock.timeMs()), paused);
  clock.update({timeMs: 12000, historical: true, speed: 604800, playing: false, reason: 'speed'});
  assert.deepEqual(sampleGuestJourney(journey, clock.timeMs()), paused);
  clock.update({timeMs: 12000, historical: true, speed: 604800, playing: true, reason: 'play'});
  const before = clock.timeMs();
  assert.deepEqual(sampleGuestJourney(journey, before), paused);
  now += 100;
  close(clock.timeMs() - before, illustrationRate(604800) * 100);
  assert.notDeepEqual(sampleGuestJourney(journey, clock.timeMs()), paused);
});

test('unknown, reverse occupancy and a different known booking cancel a stale journey', () => {
  const arrival = makeJourney('arrival'), departure = makeJourney('departure');
  assert.equal(journeyApplies(arrival, {occupancy: 'occupied', current_booking_id: 'booking1'}), true);
  assert.equal(journeyApplies(arrival, {occupancy: 'occupied', current_booking_id: 'booking2'}), false);
  assert.equal(journeyApplies(arrival, {occupancy: 'occupied'}), true, 'missing identity does not prove a different guest');
  for (const occupancy of ['vacant', 'unknown', undefined]) assert.equal(journeyApplies(arrival, {occupancy}), false);
  assert.equal(journeyApplies(departure, {occupancy: 'vacant'}), true);
  for (const occupancy of ['occupied', 'unknown', undefined]) assert.equal(journeyApplies(departure, {occupancy}), false);
});

test('journey samples clamp invalid/backward time and remain stable after completion without mutating source routes', () => {
  const frozen = arrivalRoute.map(point => Object.freeze([...point])); Object.freeze(frozen);
  const route = guestJourneyRoute('departure', frozen);
  const journey = createGuestJourney({kind: 'departure', ...route, startedAt: 100, waitYaw: Math.PI});
  assert.deepEqual(frozen, arrivalRoute);
  assert.deepEqual(sampleGuestJourney(journey, -100), sampleGuestJourney(journey, 100));
  assert.deepEqual(sampleGuestJourney(journey, NaN), sampleGuestJourney(journey, 100));
  assert.deepEqual(sampleGuestJourney(journey, 1e9), sampleGuestJourney(journey, 100 + journey.duration));
  assert.throws(() => guestJourneyRoute('unknown', arrivalRoute), RangeError);
  assert.throws(() => guestJourneyRoute('arrival', [[NaN, 1], [0, 0]]), TypeError);
  assert.throws(() => createGuestJourney({kind: 'arrival', ...route, receptionIndex: 50, startedAt: 0, waitYaw: 0}), TypeError);
});
