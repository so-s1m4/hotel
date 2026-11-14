import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {placeCamera, pickVisiblePerson, visibleInScene} from './scene-interaction.js';

test('exact camera placement clears pending OrbitControls rotation and pan', () => {
  const dom = {style: {}, addEventListener() {}, removeEventListener() {}, getRootNode() {return this;}};
  const camera = new THREE.PerspectiveCamera(37, 1, .1, 320); camera.position.set(22, 48, 55);
  const controls = new OrbitControls(camera, dom); controls.enableDamping = true;
  controls._rotateLeft(.8); controls._pan(80, 50);
  const position = new THREE.Vector3(10, 30, 40), target = new THREE.Vector3(0, .75, 3);
  placeCamera(controls, camera, position, target);
  for (let i = 0; i < 160; i++) controls.update();
  assert.ok(camera.position.distanceTo(position) < 1e-8);
  assert.ok(controls.target.distanceTo(target) < 1e-8);
  assert.equal(controls.enableDamping, true); controls.dispose();
});

test('opaque foreground blocks picking while hidden ancestors and sprites do not', () => {
  const scene = new THREE.Scene(), building = new THREE.Group(), staff = new THREE.Group();
  scene.add(building, staff);
  const wall = new THREE.Mesh(new THREE.BoxGeometry(2, 2, .3), new THREE.MeshBasicMaterial());
  wall.position.z = 2; building.add(wall);
  const root = new THREE.Group(), actor = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  const person = {name: 'Test', root}; root.userData.person = person; root.add(actor); staff.add(root);
  const ray = new THREE.Raycaster(new THREE.Vector3(0, 0, 5), new THREE.Vector3(0, 0, -1));
  scene.updateMatrixWorld(true);
  assert.equal(pickVisiblePerson(ray, building, staff, scene), null);
  wall.visible = false;
  assert.equal(pickVisiblePerson(ray, building, staff, scene), person);
  staff.visible = false;
  assert.equal(pickVisiblePerson(ray, building, staff, scene), null);
  staff.visible = true; root.removeFromParent();
  assert.equal(visibleInScene(root, scene), false);
});
