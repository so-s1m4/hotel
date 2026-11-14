// Illustrative staff positions, relative to their room/zone anchor. Four
// separate lanes cover small teams; this is not a general crowd solver.
export function staffPlacement(kind, time, phase = 0, {robot = false, slot = 0, count = 1} = {}) {
  const t = time + phase;
  const lanes = Math.max(1, Math.min(4, count)), lane = slot % lanes;
  const offset = lane - (lanes - 1) / 2;
  const pace = (rate, span, x, z, axis = 'x') => {
    const p = Math.sin(t * rate), v = Math.cos(t * rate), stride = Math.min(1, Math.abs(v) * 1.4);
    return {
      position: [x + (axis === 'x' ? p * span : 0), .27 + (robot ? .02 + Math.sin(t * 8) * .01 : Math.abs(Math.sin(t * 6.5)) * .035 * stride), z + (axis === 'z' ? p * span : 0)],
      yaw: axis === 'x' ? (v >= 0 ? Math.PI / 2 : -Math.PI / 2) : (v >= 0 ? 0 : Math.PI),
      stride, working: false,
    };
  };
  // A stationary spot at the bed's foot leaves both the guest's arrival aisle
  // and window position clear. Multiple staff assigned here still share it.
  if (kind === 'room') return {position: [-.37, robot ? .29 : .27, 1.22], yaw: 0, stride: 0, working: false};
  if (kind === 'linen') return pace(.35, .24, offset * 1.5, 1.2);
  if (kind === 'desk') {
    const value = pace(.22, lanes === 1 ? .7 : .08, offset * .95, -1.05);
    value.working = value.stride < .18;
    if (value.working) value.yaw = 0;
    return value;
  }
  // Robots and human patrols use opposite sides of the same clear corridor.
  return pace(robot ? .3 : .2, lanes === 1 ? 7 : 1.05, -4.6 + offset * 3.2, -8.2 + (robot ? -.35 : .35));
}

export function staffWorldPlacement(motion, matrix) {
  const [x, y, z] = motion.position, dx = Math.sin(motion.yaw), dz = Math.cos(motion.yaw);
  return {
    ...motion,
    position: [matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12], matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13], matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14]],
    yaw: Math.atan2(matrix[0] * dx + matrix[8] * dz, matrix[2] * dx + matrix[10] * dz),
  };
}
