import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {boxCorners, fitCameraDistance} from './camera-fit.js';

const direction = new THREE.Vector3(.55, 2.1, 1.25).normalize();
function assertFramed(points, target, aspect, minimum = 0) {
  const distance = fitCameraDistance(points, target, direction, 37, aspect, minimum);
  const camera = new THREE.PerspectiveCamera(37, aspect, .1, Math.max(320, distance + 90));
  camera.position.copy(target).addScaledVector(direction, distance);
  camera.lookAt(target); camera.updateMatrixWorld();
  for (const point of points) {
    const ndc = point.clone().project(camera);
    assert.ok(Math.abs(ndc.x) < 1 && Math.abs(ndc.y) < 1 && ndc.z > -1 && ndc.z < 1,
      `point clipped at aspect ${aspect}: ${ndc.toArray()}`);
  }
  return distance;
}

test('whole-property fit retains entrance, plinth, raised walkway and bubble heights on portrait and wide viewports', () => {
  const points = boxCorners([-14.35, -.4, -14.45], [14.35, 3.6, 24.4]);
  for (const aspect of [.25, .4, .6, 1, 1.8, 2.4]) assertFramed(points, new THREE.Vector3(0, .75, 3), aspect);
});

test('room and zone framing fits every room rotation and refits a resized detail view', () => {
  for (const angle of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const transform = new THREE.Matrix4().makeRotationY(angle).setPosition(8.2, 0, -4.6);
    const points = boxCorners([-1.61, 0, -1.81], [1.61, 3.6, 1.81]).map(point => point.applyMatrix4(transform));
    const target = new THREE.Vector3(8.2, .85, -4.6);
    const wide = assertFramed(points, target, 1.8, 10);
    const narrow = assertFramed(points, target, .3, 10);
    assert.ok(narrow > wide, 'portrait detail must zoom out to preserve the room');
  }
  for (const aspect of [.3, .6, 1.5]) {
    assertFramed(boxCorners([-2.8, 0, -1.8], [2.8, 2.8, 1.8]), new THREE.Vector3(0, .85, 0), aspect, 16);
    assertFramed(boxCorners([-4.2, 0, -2.9], [4.2, 2.8, 2.9]), new THREE.Vector3(0, .85, 0), aspect, 17);
  }
});

test('the original fixed room focus actually clips portrait viewports', () => {
  const camera = new THREE.PerspectiveCamera(37, .3, .1, 320), target = new THREE.Vector3(0, .85, 0);
  camera.position.copy(target).addScaledVector(direction, 10);camera.lookAt(target);camera.updateMatrixWorld();
  assert.ok(boxCorners([-1.61, 0, -1.81], [1.61, 3.6, 1.81]).some(point => Math.abs(point.project(camera).x) > 1));
});
