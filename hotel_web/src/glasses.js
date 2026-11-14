import * as THREE from 'three';

// Trim actual hair triangles around the face; eyewear keeps ordinary depth
// testing. Side and rear surfaces are retained rather than shrinking the hair.
const FACE_OPENING = new THREE.Box3(new THREE.Vector3(-.24, -1, .10), new THREE.Vector3(.24, .15, 1));
const FACE_ARCH = [[-.24, -1], [.24, -1], ...Array.from({length: 17}, (_, i) => {
  const angle = Math.PI / 2 - i * Math.PI / 16;
  return [.24 * Math.sin(angle), .02 + .13 * Math.cos(angle)];
})];
export const HEADWEAR = {helmetY: .10, helmetScaleY: .76, headbandY: .17};

function localMeshes(root) {
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert(), values = [];
  root.traverse(mesh => { if (mesh.isMesh) values.push({mesh, matrix: new THREE.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld)}); });
  return values;
}

function splitPolygon(vertices, distance) {
  const inside = [], outside = [];
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i], b = vertices[(i + 1) % vertices.length], da = distance(a.p), db = distance(b.p);
    (da >= 0 ? inside : outside).push(a);
    if ((da >= 0) !== (db >= 0)) {
      const k = da / (da - db);
      const v = {p: a.p.clone().lerp(b.p, k), n: a.n.clone().lerp(b.n, k), uv: a.uv.clone().lerp(b.uv, k)};
      inside.push(v); outside.push(v);
    }
  }
  return {inside, outside};
}

export function openHairForGlasses(root, rememberGeometry = () => {}) {
  const planes = FACE_ARCH.map((a, i) => {
    const b = FACE_ARCH[(i + 1) % FACE_ARCH.length];
    return p => (b[0] - a[0]) * (p.y - a[1]) - (b[1] - a[1]) * (p.x - a[0]);
  });
  planes.push(p => p.z - FACE_OPENING.min.z, p => FACE_OPENING.max.z - p.z);
  for (const {mesh, matrix} of localMeshes(root)) {
    mesh.geometry.computeBoundingBox();
    if (!mesh.geometry.boundingBox.clone().applyMatrix4(matrix).intersectsBox(FACE_OPENING)) continue;
    // Geometry caches are shared between residents: never reshape an original.
    const source = mesh.geometry, index = source.index, p = source.attributes.position, n = source.attributes.normal, uv = source.attributes.uv;
    const inverse = matrix.clone().invert(), positions = [], normals = [], uvs = [];
    const emit = polygon => {
      for (let j = 1; j + 1 < polygon.length; j++) {
        const triangle = [polygon[0], polygon[j], polygon[j + 1]];
        if (new THREE.Triangle(...triangle.map(v => v.p)).getArea() < 1e-12) continue;
        for (const v of triangle) {
          positions.push(...v.p.clone().applyMatrix4(inverse).toArray());
          normals.push(...v.n.clone().normalize().toArray()); uvs.push(...v.uv.toArray());
        }
      }
    };
    const count = index ? index.count : p.count;
    for (let i = 0; i < count; i += 3) {
      let remaining = [0, 1, 2].map(offset => {
        const j = index ? index.getX(i + offset) : i + offset;
        return {p: new THREE.Vector3().fromBufferAttribute(p, j).applyMatrix4(matrix), n: new THREE.Vector3().fromBufferAttribute(n, j), uv: new THREE.Vector2().fromBufferAttribute(uv, j)};
      });
      for (const plane of planes) {
        const {inside, outside} = splitPolygon(remaining, plane);
        if (outside.length >= 3) emit(outside);
        remaining = inside;
        if (remaining.length < 3) break;
      }
    }
    const result = new THREE.BufferGeometry();
    result.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    result.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    result.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    result.computeBoundingBox(); result.computeBoundingSphere();
    rememberGeometry(result); mesh.geometry = result;
  }
}

export function createGlasses(hair, material, rememberGeometry = () => {}) {
  const group = new THREE.Group(); group.name = 'glasses';
  const bounds = new THREE.Box3();
  for (const {mesh, matrix} of localMeshes(hair)) {
    mesh.geometry.computeBoundingBox(); bounds.union(mesh.geometry.boundingBox.clone().applyMatrix4(matrix));
  }
  const sideX = Math.max(.278, Math.abs(bounds.min.x) + .026, Math.abs(bounds.max.x) + .026);
  const add = (name, geometry) => {
    rememberGeometry(geometry);
    const mesh = new THREE.Mesh(geometry, material); mesh.name = name; mesh.receiveShadow = true; group.add(mesh); return mesh;
  };
  for (const side of [-1, 1]) {
    add(`lens-${side}`, new THREE.TorusGeometry(.058, .007, 10, 48)).position.set(side * .09, -.01, .278);
    const path = new THREE.CurvePath();
    const lens = new THREE.Vector3(side * .148, -.01, .278);
    const bend = new THREE.Vector3(side * sideX, -.01, .175);
    const ear = new THREE.Vector3(side * sideX, -.01, -.085);
    // Sweep back immediately from the lens instead of projecting a wide,
    // square bar across the front of the face in oblique views.
    path.add(new THREE.QuadraticBezierCurve3(lens, bend, ear));
    path.add(new THREE.LineCurve3(ear, new THREE.Vector3(side * sideX, -.055, -.12)));
    add(`temple-${side}`, new THREE.TubeGeometry(path, 48, .006, 8, false));
  }
  const bridge = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-.032, -.01, .278), new THREE.Vector3(0, .016, .285), new THREE.Vector3(.032, -.01, .278));
  add('bridge', new THREE.TubeGeometry(bridge, 16, .006, 8, false));
  return group;
}
