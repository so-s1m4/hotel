import * as THREE from 'three';

export function boxCorners(min, max) {
  const points = [];
  for (const x of [min[0], max[0]]) for (const y of [min[1], max[1]]) for (const z of [min[2], max[2]]) {
    points.push(new THREE.Vector3(x, y, z));
  }
  return points;
}

/** Fit both projected axes, including depth, with a small visible margin. */
export function fitCameraDistance(points, target, direction, fov, aspect, minimum = 0) {
  if (!points.length || !Number.isFinite(aspect) || aspect <= 0 || !Number.isFinite(fov) || fov <= 0 || fov >= 180) {
    throw new RangeError('Invalid camera framing');
  }
  const forward = direction.clone().normalize();
  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), forward);
  if (right.lengthSq() < 1e-12) right.set(1, 0, 0);
  right.normalize();
  const up = new THREE.Vector3().crossVectors(forward, right).normalize();
  const tanY = Math.tan(THREE.MathUtils.degToRad(fov / 2)) / 1.08, tanX = tanY * aspect;
  let distance = minimum;
  for (const point of points) {
    const delta = point.clone().sub(target), depth = delta.dot(forward);
    distance = Math.max(distance, depth + Math.abs(delta.dot(right)) / tanX,
      depth + Math.abs(delta.dot(up)) / tanY, depth + .2);
  }
  return distance;
}
