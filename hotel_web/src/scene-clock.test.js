import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSceneClock, illustrationRate} from './scene-clock.js';
import {createPlaybackClock, PLAYBACK_SPEEDS} from './playback.js';

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} != ${expected}`);

test('every offered timeline speed produces a distinct, increasing decorative motion rate', () => {
  let previous = 1;
  for (const {value} of PLAYBACK_SPEEDS) {
    const clock = createSceneClock({now: () => 0});
    clock.update({timeMs: 0, speed: value, historical: true});
    const secondsPerSecond = clock.timeMs(1000) / 1000;
    assert.ok(secondsPerSecond > previous, `${value} must move faster than the previous selection`);
    assert.ok(secondsPerSecond < 8, 'available speeds remain below the perceptual cap');
    assert.equal(clock.state().speed, value, 'source multiplier is not compressed');
    previous = secondsPerSecond;
  }
  assert.equal(illustrationRate(1), 1);
  assert.equal(illustrationRate(.5), .5);
  assert.equal(illustrationRate(0), 0);
  assert.equal(illustrationRate(-1), 0);
  assert.equal(illustrationRate(NaN), 1);
  assert.equal(illustrationRate(1e12), 8);
});

test('speed changes settle the old motion rate without snapping to advancing source time', () => {
  let now = 0;
  const clock = createSceneClock({now: () => now});
  clock.update({timeMs: 1000, speed: 60, historical: true, reason: 'load'});
  now = 1500;
  const before = clock.timeMs();
  const update = clock.update({timeMs: 91000, speed: 3600, historical: true, reason: 'speed'});
  assert.equal(update.reset, false);
  close(clock.timeMs(), before);
  assert.equal(clock.state().sourceTimeMs, 91000);
  now += 1000;
  close(clock.timeMs() - before, illustrationRate(3600) * 1000);
  const beforeLower = clock.timeMs();
  clock.update({timeMs: 3691000, speed: 60, historical: true, reason: 'speed'});
  close(clock.timeMs(), beforeLower);
  now += 1000;
  close(clock.timeMs() - beforeLower, illustrationRate(60) * 1000);
});

test('pause and reduced motion freeze decorative phases while source timestamps remain exact', () => {
  let now = 0;
  const clock = createSceneClock({now: () => now});
  clock.update({timeMs: 0, speed: 900, historical: true});
  now = 1000;
  clock.update({timeMs: 900000, playing: false, speed: 900, historical: true, reason: 'pause'});
  const paused = clock.timeMs();
  now += 100000;
  assert.equal(clock.timeMs(), paused);
  clock.update({timeMs: 900000, playing: false, speed: 604800, historical: true, reason: 'speed'});
  assert.equal(clock.timeMs(), paused);
  clock.update({timeMs: 900000, playing: true, speed: 604800, historical: true, reason: 'play'});
  assert.equal(clock.timeMs(), paused);
  now += 1000;
  close(clock.timeMs() - paused, illustrationRate(604800) * 1000);

  const reduced = createSceneClock({reducedMotion: true, now: () => now});
  reduced.update({timeMs: 1234, speed: 604800, historical: true, reason: 'load'});
  const frozen = reduced.timeMs();
  now += 1000;
  reduced.update({timeMs: 604801234, speed: 60, historical: true});
  assert.equal(reduced.timeMs(), frozen);
  assert.equal(reduced.state().sourceTimeMs, 604801234);
});

test('seek and restart produce repeatable poses and normal updates stay continuous across midnight', () => {
  let now = 0;
  const clock = createSceneClock({now: () => now});
  const source = Date.parse('2026-11-14T23:59:59Z');
  clock.update({timeMs: source, historical: true, reason: 'seek'});
  const selected = clock.timeMs();
  assert.equal(selected, 86399000);
  now = 1500;
  const before = clock.timeMs();
  clock.update({timeMs: source + 1500, historical: true});
  assert.equal(clock.timeMs(), before, 'crossing a day must not jump the decorative phase');
  now += 1000;
  assert.equal(clock.update({timeMs: source, historical: true, reason: 'seek'}).reset, true);
  assert.equal(clock.timeMs(), selected);
  now += 2000;
  clock.update({timeMs: source, historical: true, playing: false, reason: 'restart'});
  assert.equal(clock.timeMs(), selected);
  now += 5000;
  assert.equal(clock.timeMs(), selected);
});

test('a tour phase changes decorative speed continuously without changing its authoritative clock', () => {
  let now = 0, frame;
  const day = 86400000;
  const source = createPlaybackClock({start: 0, end: 30 * day, operationalStart: 2 * day, tour: true,
    now: () => now, requestFrame: callback => {frame = callback; return 1;}, cancelFrame: () => {}});
  const scene = createSceneClock({now: () => now});
  const apply = reason => {
    const tick = source.state();
    return scene.update({timeMs: tick.time_ms, speed: tick.speed, playing: tick.playing, historical: true, reason});
  };
  apply('load'); source.play(); apply('play');
  const firstRate = illustrationRate(source.state().speed);
  now = 5000;
  const beforeBoundary = scene.timeMs();
  frame(now);
  const secondRate = illustrationRate(source.state().speed);
  assert.notEqual(firstRate, secondRate);
  assert.equal(apply('tick').reset, false);
  close(scene.timeMs(), beforeBoundary);
  assert.equal(scene.state().sourceTimeMs, 2 * day);
  now += 1000;
  close(scene.timeMs() - beforeBoundary, secondRate * 1000);
  assert.equal(source.state().time_ms, 2 * day, 'decorative reads cannot advance the source clock');
  source.destroy();
});
