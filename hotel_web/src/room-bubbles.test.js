import test from 'node:test';
import assert from 'node:assert/strict';
import {roomBubbles, isPendingProposal, isActionableProposal} from './room-bubbles.js';

const rooms = [{id: 'R110', occupancy: 'occupied'}, {id: 'R208', occupancy: 'vacant'}];
const historical = values => ({source: 'historical_dataset', rooms, messages: [], proposals: [], ...values});
const message = (id, room_id, intent) => ({id, room_id, intents: [{intent}], status: 'classified'});
const proposal = values => ({id: 'decision1', room_id: 'R110', request_ids: ['request1'],
  historical: true, status: 'pending_human_approval', intent: 'water_leak', ...values});

test('historical pending approvals create bubbles without live active-request counts or action permission', () => {
  const pending = proposal();
  const state = historical({proposals: [pending], messages: [message('request1', 'R110', 'water_issue')]});
  assert.deepEqual(roomBubbles(state), [{room: 'R110', intent: 'water_issue', pending: true}]);
  assert.equal(isPendingProposal(pending), true);
  assert.equal(isActionableProposal(pending), false);
  assert.equal(isActionableProposal({...pending, historical: false}), true);
});

test('a pending icon uses its own request ID, not a newer unrelated message in the same room', () => {
  const state = historical({proposals: [proposal()], messages: [
    message('request1', 'R110', 'water_issue'), message('other', 'R110', 'wifi_help')]});
  assert.deepEqual(roomBubbles(state), [{room: 'R110', intent: 'water_issue', pending: true}]);
  state.proposals[0].request_ids = ['outside-recent-window'];
  assert.deepEqual(roomBubbles(state), [{room: 'R110', intent: 'unknown', pending: true}]);
});

test('a supported pending intent remains usable when its source message is outside the recent window', () => {
  const state = historical({proposals: [proposal({intent: 'access_issue', request_ids: []})]});
  assert.deepEqual(roomBubbles(state), [{room: 'R110', intent: 'access_issue', pending: true}]);
});

test('automatic replay shows actual recent guest messages without claiming pending or occupied status', () => {
  const state = historical({messages: [message('first', 'R208', 'early_checkin'),
    message('newer', 'R208', 'extra_towels'), message('review', 'R110', 'unknown')]});
  state.messages[2].status = 'needs_review';
  assert.deepEqual(roomBubbles(state), [
    {room: 'R110', intent: 'unknown', pending: false},
    {room: 'R208', intent: 'extra_towels', pending: false}]);
  assert.equal(state.rooms[1].occupancy, 'vacant');
});

test('pause keeps the current prefix; backward seek and restart immediately remove future bubbles', () => {
  const early = historical({messages: [message('request1', 'R110', 'water_issue')]});
  const later = historical({messages: [...early.messages, message('request2', 'R208', 'wifi_help')],
    proposals: [proposal()]});
  const playing = roomBubbles({...later, playback: {playing: true, at_utc: '2026-01-10T12:00:00Z'}});
  assert.deepEqual(roomBubbles({...later, playback: {playing: false, at_utc: '2026-01-10T12:00:00Z'}}), playing);
  assert.deepEqual(roomBubbles(early), [{room: 'R110', intent: 'water_issue', pending: false}]);
  assert.deepEqual(roomBubbles(historical({playback: {before_first: true}})), []);
  assert.deepEqual(roomBubbles(later), playing);
});

test('resolution removes the pending badge while a still-recorded recent message remains a message', () => {
  const messages = [message('request1', 'R110', 'water_issue')];
  assert.equal(roomBubbles(historical({messages, proposals: [proposal()]}))[0].pending, true);
  for (const status of ['approved', 'rejected', 'cancelled', 'expired']) {
    assert.deepEqual(roomBubbles(historical({messages, proposals: [proposal({status})]})),
      [{room: 'R110', intent: 'water_issue', pending: false}]);
  }
  assert.deepEqual(roomBubbles(historical({proposals: [proposal({status: 'cancelled'})]})), []);
});

test('snapshot replacement removes messages that leave the bounded feed without declaring resolution', () => {
  assert.equal(roomBubbles(historical({messages: [message('old', 'R110', 'water_issue')]})).length, 1);
  assert.deepEqual(roomBubbles(historical({messages: [message('current', 'R208', 'wifi_help')]})),
    [{room: 'R208', intent: 'wifi_help', pending: false}]);
  assert.deepEqual(roomBubbles(historical({messages: [], proposals: [proposal()]})),
    [{room: 'R110', intent: 'unknown', pending: true}]);
});

test('room appearance, counters and unassigned assets cannot fabricate historical message bubbles', () => {
  const state = historical({rooms: [{id: 'R110', status: 'attention', active_request_count: 9}],
    messages: [message('hotel', null, 'water_issue'), message('elsewhere', 'R999', 'water_issue')],
    proposals: [proposal({room_id: 'BUILDING'})]});
  assert.deepEqual(roomBubbles(state), []);
  assert.deepEqual(roomBubbles(), []);
});

test('live sandbox preserves pending and active-count behavior rather than displaying all old messages', () => {
  const state = {source: 'live', rooms, proposals: [], messages: [message('old', 'R110', 'water_issue')]};
  assert.deepEqual(roomBubbles(state), []);
  assert.deepEqual(roomBubbles({...state, rooms: [{id: 'R110', active_request_count: 1}]}),
    [{room: 'R110', intent: 'water_issue', pending: false}]);
  assert.deepEqual(roomBubbles({...state, proposals: [proposal({historical: false, intent: 'water_issue'})]}),
    [{room: 'R110', intent: 'water_issue', pending: true}]);
});

test('bubble projection does not change source messages, proposals or rooms', () => {
  const state = historical({messages: [message('request1', 'R110', 'water_issue')], proposals: [proposal()]});
  const before = structuredClone(state);
  const freeze = value => {if (value && typeof value === 'object') {Object.freeze(value); Object.values(value).forEach(freeze);}};
  freeze(state);
  assert.equal(roomBubbles(state).length, 1);
  assert.deepEqual(state, before);
});
