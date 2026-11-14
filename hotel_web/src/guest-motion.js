// Illustrative circulation for the pinwheel layout. Its inner corridor ends
// face the next wing's rooms, so guests enter from the open outer ends.
export const WALKWAY_EDGE = 13.4;
export const WALKWAY_WIDTH = 1.16;
// Meets the lobby's stone surface and overlaps its south edge. Entry/exit
// figures use the same floor height throughout the illustrative journey.
export const ENTRANCE_WALKWAY = {x: -6, z: 22.3, width: 3, depth: 4.2, height: .2, y: .1285};
export const ROOM_ARRIVAL_POINTS = [
  [.89, -1.7], [.89, -.4], [.39, -.4], [.39, 1.22], [.3, 1.22],
];

export function guestArrivalRoute(wing, corridorDoor, roomPoints) {
  const e = WALKWAY_EDGE;
  const approaches = [
    [[-e, e], [-e, -8.2]],
    [[-e, e], [-e, -e], [8.2, -e]],
    [[e, e], [e, 8.2]],
    [[-8.2, e]],
  ];
  if (!Number.isInteger(wing) || !approaches[wing]) throw new RangeError('Unknown hotel wing');
  const points = [[-6, 18], [-9.3, 18], [-9.3, e], ...approaches[wing], corridorDoor, ...roomPoints];
  if (points.some(point => !Array.isArray(point) || point.length !== 2 || !point.every(Number.isFinite))) {
    throw new TypeError('Arrival route requires finite ground-plane points');
  }
  return points.filter((point, index) => !index || point.some((value, axis) => value !== points[index - 1][axis]));
}

export function arrivalWaitingYaw(start, desk) {
  return Math.atan2(desk[0] - start[0], desk[1] - start[1]);
}

// Positions share the same clear aisle as arrivals. The sleeping root is at
// the bed's foot: rotating the rig puts the head towards the headboard.
export function residentPlacement(activity, time, seed) {
  if (activity === 0) return {position: [-.65, .98, .38], yaw: 0};
  if (activity === 1) return {position: [.94, .42, 1.05], yaw: Math.PI};
  if (activity === 2) return {position: [.3, .27, 1.22], yaw: 0};
  const phase = seed * 1.73, turn = time * .5 + phase;
  const walk = Math.sin(time * 4 + phase);
  return {
    position: [.39, .27 + Math.abs(walk) * .03, .3 + Math.sin(turn) * .5],
    yaw: Math.cos(turn) >= 0 ? 0 : Math.PI,
    stride: Math.min(1, Math.abs(Math.cos(turn)) * 1.3),
  };
}
