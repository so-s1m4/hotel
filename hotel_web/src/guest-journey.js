// These are short illustrations of observed occupancy transitions. They never
// advance source time, change occupancy, or reconstruct skipped source events.
export function observedGuestTransition(previous, current) {
  if (previous?.occupancy === 'vacant' && current?.occupancy === 'occupied') return 'arrival';
  if (previous?.occupancy === 'occupied' && current?.occupancy === 'vacant') return 'departure';
  return null;
}

export function journeyApplies(journey, room) {
  if (!journey || room?.occupancy !== (journey.kind === 'arrival' ? 'occupied' : 'vacant')) return false;
  return !(journey.kind === 'arrival' && journey.bookingId && room.current_booking_id
    && journey.bookingId !== room.current_booking_id);
}

// The reviewed arrival route runs from the guest side of reception to the room.
// Both directions visit reception; the entrance path lies south of the desk.
export function guestJourneyRoute(kind, arrivalRoute) {
  if (!['arrival', 'departure'].includes(kind)) throw new RangeError('Unknown guest journey');
  if (!Array.isArray(arrivalRoute) || arrivalRoute.length < 2) throw new TypeError('A guest route needs at least two points');
  const points = arrivalRoute.map(point => {
    if (!Array.isArray(point) || point.length !== 2 || !point.every(Number.isFinite)) throw new TypeError('Invalid guest route point');
    return [...point];
  });
  if (kind === 'arrival') return {points: [[-6, 24], ...points], receptionIndex: 1};
  points.reverse();
  return {points: [...points, [-6, 24]], receptionIndex: points.length - 1};
}

export function createGuestJourney({kind, points, receptionIndex, startedAt, waitYaw, bookingId = null}) {
  if (!['arrival', 'departure'].includes(kind) || !Number.isFinite(startedAt) || !Number.isFinite(waitYaw)
    || !Array.isArray(points) || points.length < 2 || !Number.isInteger(receptionIndex)
    || receptionIndex < 0 || receptionIndex >= points.length) throw new TypeError('Invalid guest journey');
  let length = 0;
  const distances = [0];
  const copied = points.map(point => {
    if (!Array.isArray(point) || point.length !== 2 || !point.every(Number.isFinite)) throw new TypeError('Invalid guest journey point');
    return [...point];
  });
  for (let index = 1; index < copied.length; index++) {
    length += Math.hypot(copied[index][0] - copied[index - 1][0], copied[index][1] - copied[index - 1][1]);
    distances.push(length);
  }
  return {kind, points: copied, distances, length, receptionDistance: distances[receptionIndex],
    startedAt, waitYaw, bookingId, duration: length / 2.5 * 1000 + 1600};
}

export function sampleGuestJourney(journey, visualTime) {
  const elapsed = Number.isFinite(visualTime) ? Math.max(0, visualTime - journey.startedAt) : 0;
  const receptionAt = journey.receptionDistance / 2.5 * 1000;
  const waiting = elapsed >= receptionAt && elapsed < receptionAt + 1600;
  const movingTime = elapsed < receptionAt ? elapsed : waiting ? receptionAt : elapsed - 1600;
  const travelled = Math.min(journey.length, Math.max(0, movingTime * 2.5 / 1000));
  const finished = elapsed >= journey.duration;
  let index = 0;
  while (index < journey.points.length - 2 && travelled >= journey.distances[index + 1]) index++;
  const from = journey.points[index], to = journey.points[index + 1];
  const length = journey.distances[index + 1] - journey.distances[index];
  const fraction = length ? Math.min(1, (travelled - journey.distances[index]) / length) : 1;
  return {position: from.map((value, axis) => value + (to[axis] - value) * fraction),
    yaw: waiting ? journey.waitYaw : Math.atan2(to[0] - from[0], to[1] - from[1]),
    moving: !waiting && !finished, phase: finished ? 'complete' : waiting ? 'reception' : 'walking', finished};
}
