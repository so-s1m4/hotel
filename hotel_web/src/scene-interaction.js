// Flush OrbitControls' pending pan/rotation through its public update API
// before applying an exact programmatic view.
export function placeCamera(controls, camera, position, target) {
  const damping = controls.enableDamping, rotating = controls.autoRotate;
  controls.enableDamping = false; controls.autoRotate = false;
  controls.update();
  camera.position.copy(position); controls.target.copy(target);
  controls.update();
  controls.enableDamping = damping; controls.autoRotate = rotating;
}

export function visibleInScene(object, scene) {
  for (let node = object; node; node = node.parent) {
    if (!node.visible) return false;
    if (node === scene) return true;
  }
  return false;
}

export function pickVisiblePerson(raycaster, building, staffGroup, scene) {
  // One depth-ordered query lets opaque architecture occlude people. Sprites
  // and decorative translucent surfaces do not block an actor behind them.
  for (const hit of raycaster.intersectObjects([building, staffGroup], true)) {
    if (hit.object.isSprite || !visibleInScene(hit.object, scene)) continue;
    let node = hit.object;
    while (node && !node.userData.person) node = node.parent;
    if (node) return node.userData.person;
    const mats = Array.isArray(hit.object.material) ? hit.object.material : [hit.object.material];
    const mat = mats[hit.face?.materialIndex || 0];
    if (mat && (!mat.transparent || mat.opacity >= 1)) return null;
  }
  return null;
}
