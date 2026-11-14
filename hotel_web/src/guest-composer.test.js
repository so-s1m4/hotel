import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source = readFileSync(new URL('./main.js', import.meta.url), 'utf8');

// Exercise the actual page controllers without starting WebGL, loading an
// archive, or contacting the server/model. Browser QA covers layout and focus.
function controller(name) {
  const start = source.search(new RegExp(`^(?:async )?function ${name}\\(`, 'm'));
  assert.ok(start >= 0, `Missing controller ${name}`);
  const firstLine = source.indexOf('\n', start);
  const end = source.slice(start, firstLine).trimEnd().endsWith('}')
    ? firstLine : source.indexOf('\n}', firstLine) + 2;
  assert.ok(end > start, `Unclosed controller ${name}`);
  return source.slice(start, end);
}

const controllers = ['openRoomPanel', 'bindComposerRoom', 'renderGuestComposer', 'openGuestComposer',
  'openComposerSandbox', 'resumeGuestComposer', 'roomById', 'showRoom', 'unpinRoom', 'selectRoom',
  'renderRoom', 'setBusy', 'sendMessage', 'chooseScenario'].map(controller).join('\n');
const scenarioStart = source.indexOf('const scenarios = [');
const scenarios = source.slice(scenarioStart, source.indexOf('\n];', scenarioStart) + 3);
const wiringStart = source.indexOf("document.querySelectorAll('[data-panel]').forEach(b=>b.onclick=");
const wiringEnd = source.indexOf("$('#compose-sandbox').onclick=openComposerSandbox;", wiringStart);
assert.ok(scenarioStart >= 0 && wiringStart >= 0 && wiringEnd > wiringStart);
const wiring = source.slice(wiringStart, wiringEnd) + "$('#compose-sandbox').onclick=openComposerSandbox;";
const onViewStart = source.indexOf('  onView(result){');
const onViewEnd = source.indexOf('\n  }\n});', onViewStart);
assert.ok(onViewStart >= 0 && onViewEnd > onViewStart);
const onView = source.slice(onViewStart, onViewEnd + 4);

function setup({historical = false, deferSandbox = false, post} = {}) {
  const nodes = new Map(), calls = [], toasts = [];
  let focused = null, sequence = 0;
  const rooms = ['R208', 'R305', 'R102', 'R403'].map(id => ({id, number: id.slice(1), occupancy: 'occupied', status: 'occupied'}));
  const snapshot = {source: 'live', rooms, proposals: [], messages: [], model: {status: 'connected'}};
  function element(key) {
    if (!nodes.has(key)) {
      const classes = new Set();
      nodes.set(key, {value: '', hidden: key.startsWith('#panel-'), disabled: false,
        attributes: {}, textContent: '', innerHTML: '', dataset: {},
        classList: {add: value => classes.add(value), remove: value => classes.delete(value),
          contains: value => classes.has(value), toggle(value, enabled = !classes.has(value)) {
            if (enabled) classes.add(value); else classes.delete(value); return enabled;
          }},
        setAttribute(name, value) {this.attributes[name] = value;},
        focus() {focused = key;}, click() {return this.onclick?.({target: this});}, close() {},
        querySelector(selector) {
          const id = /^option\[value="([^"]+)"\]$/.exec(selector)?.[1];
          return rooms.some(room => room.id === id) ? {value: id} : null;
        },
      });
    }
    return nodes.get(key);
  }
  const buttons = ['compose', 'rooms'].map(panel => {
    const button = element(`button:${panel}`); button.dataset.panel = panel; return button;
  });
  const cells = rooms.map(room => {const cell = element(`cell:${room.id}`); cell.dataset.room = room.id; return cell;});
  element('#room-select').value = 'R208'; element('#language').value = 'en';
  element('#message-input').value = 'Please help with the room key.';
  const api = async (path, body) => {
    calls.push({path, body: {...body}});
    return post ? post(path, body, snapshot) : {
      snapshot, request_id: body.request_id, request: {status: 'no_action'},
    };
  };
  const create = new Function('env', `
    const {$, document, api, snapshot, historical, deferSandbox, toast, crypto} = env;
    let liveState = snapshot, state = historical ? {...snapshot, source: 'historical_dataset'} : snapshot;
    let selectedRoom = 'R208', pinnedRoom = null, selectedProposal = null, busy = false,
      pendingRequest = null, tourRunning = false, composeRoom = null, pendingComposeRoom = null;
    let viewing = historical;
    const replayControls = {isViewing: () => viewing};
    const scene = {setPinned() {}, focusRoom() {}, tour() {}};
    const names = {occupied: 'Occupied'}, icon = () => '', escape = value => String(value ?? '');
    const markCamera = () => {}, renderPhone = () => {}, isActionable = () => false;
    ${scenarios}
    ${controllers}
    function render() {renderRoom(); renderGuestComposer(); resumeGuestComposer();}
    $('#sandbox-mode').onclick = () => {viewing = false; if (!deferSandbox) {state = liveState; render();}};
    const historyCallbacks = {${onView}};
    ${wiring}
    render();
    return {openGuestComposer, showRoom, selectRoom, unpinRoom, chooseScenario, openRoomPanel,
      sendMessage, renderGuestComposer, resumeGuestComposer,
      read: () => ({state, liveState, selectedRoom, pinnedRoom, composeRoom, pendingComposeRoom, busy, pendingRequest}),
      receiveHistory(result) {viewing = true; historyCallbacks.onView(result);},
      switchSource(value) {viewing = value; state = value ? {...snapshot, source: 'historical_dataset'} : liveState; render();},
    };
  `);
  const control = create({$: element, document: {querySelectorAll: selector => selector === '[data-panel]' ? buttons : selector === '.room-cell' ? cells : []},
    api, snapshot, historical, deferSandbox, toast: (...args) => toasts.push(args), crypto: {randomUUID: () => `test-request-${++sequence}`}});
  return {control, element, buttons, calls, toasts, snapshot, get focused() {return focused;}};
}

test('both guest-message entry points open and focus the selected room composer', () => {
  const h = setup();
  h.buttons[0].click();
  assert.equal(h.element('#panel-compose').hidden, false);
  assert.equal(h.element('#message-form').hidden, false);
  assert.equal(h.element('#room-select').value, 'R208');
  assert.equal(h.focused, '#message-input');
  h.control.openRoomPanel('compose', false);
  h.control.selectRoom('R305');
  h.element('#message-this-room').click();
  assert.equal(h.element('#panel-compose').hidden, false);
  assert.equal(h.element('#room-select').value, 'R305');
  assert.equal(h.control.read().composeRoom, 'R305');
  assert.equal(h.calls.length, 0, 'opening must never submit a request');
});

test('incidental hover cannot retarget an open draft; explicit room selection can', () => {
  const h = setup(); h.control.openGuestComposer();
  h.control.showRoom('R305');
  assert.equal(h.control.read().selectedRoom, 'R305');
  assert.equal(h.element('#room-select').value, 'R208');
  assert.equal(h.control.read().composeRoom, 'R208');
  h.control.selectRoom('R403'); h.control.unpinRoom();
  assert.equal(h.control.read().pinnedRoom, null);
  assert.equal(h.element('#room-select').value, 'R403');
  h.control.showRoom('R102');
  assert.equal(h.element('#room-select').value, 'R403');
  h.control.openRoomPanel('compose', false);
  h.control.showRoom('R305'); h.buttons[0].click();
  assert.equal(h.element('#room-select').value, 'R305');
});

test('a scenario keeps its declared visible destination even with another room pinned', async () => {
  const h = setup(); h.control.selectRoom('R208');
  h.control.chooseScenario('access');
  assert.equal(h.control.read().pinnedRoom, 'R208');
  assert.equal(h.element('#panel-compose').hidden, false);
  assert.equal(h.element('#room-select').value, 'R305');
  assert.equal(h.control.read().composeRoom, 'R305');
  await h.control.sendMessage();
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].body.room_id, 'R305');
  assert.equal(h.calls[0].body.language, 'de');
  assert.match(h.calls[0].body.text, /Zimmerkarte/);
  h.control.openRoomPanel('compose', false); h.buttons[0].click();
  assert.equal(h.element('#room-select').value, 'R208', 'reopening from the pinned card binds that room explicitly');
});

test('replay explains read-only messages and explicitly opens sandbox with the captured room without posting', async () => {
  const h = setup({historical: true}); h.control.selectRoom('R305'); h.buttons[0].click();
  assert.equal(h.element('#message-form').hidden, true);
  assert.equal(h.element('.quick-scenarios').hidden, true);
  assert.equal(h.element('#compose-readonly').hidden, false);
  assert.match(h.element('#compose-readonly-note').textContent, /read-only.*Room 305/);
  assert.equal(h.focused, null);
  await h.control.sendMessage();
  h.element('#compose-sandbox').click();
  assert.equal(h.control.read().state.source, 'live');
  assert.equal(h.element('#message-form').hidden, false);
  assert.equal(h.element('#compose-readonly').hidden, true);
  assert.equal(h.element('#room-select').value, 'R305');
  assert.equal(h.control.read().pendingComposeRoom, null);
  assert.equal(h.focused, '#message-input');
  assert.equal(h.calls.length, 0);
});

test('empty text and unavailable destinations do not submit', async () => {
  const h = setup(); h.control.openGuestComposer();
  h.element('#message-input').value = '  '; await h.control.sendMessage();
  h.element('#message-input').value = 'Need help';
  h.element('#room-select').value = 'R999'; await h.control.sendMessage();
  assert.equal(h.calls.length, 0);
  assert.ok(h.toasts.some(([message]) => /room/i.test(message)));
});

test('returning to replay cancels a deferred sandbox composer intent', () => {
  const h = setup({historical: true, deferSandbox: true}); h.control.openGuestComposer('R305');
  h.element('#compose-sandbox').click();
  assert.equal(h.control.read().pendingComposeRoom, 'R305');
  h.control.receiveHistory({snapshot: {rooms: h.snapshot.rooms}, job: {progress: {}}, playback: {playing: false}});
  assert.equal(h.control.read().pendingComposeRoom, null);
  h.control.switchSource(false);
  assert.equal(h.focused, null, 'a later sandbox visit must not revive a canceled focus request');
  assert.equal(h.calls.length, 0);
});

test('submission uses the visible room and language, and a failed identical retry keeps its request ID', async () => {
  let attempt = 0;
  const h = setup({post: async (path, body, snapshot) => {
    if (++attempt === 1) throw new Error('Connection interrupted');
    return {snapshot, request_id: body.request_id, request: {status: 'no_action'}};
  }});
  h.control.openGuestComposer('R403'); h.element('#message-input').value = '  Two towels please.  ';
  h.element('#language').value = 'it';
  await h.control.sendMessage();
  assert.equal(h.control.read().busy, false);
  assert.equal(h.element('#send-message').disabled, false);
  await h.control.sendMessage();
  assert.equal(h.calls[0].path, '/api/messages');
  assert.deepEqual(h.calls[0].body, {text: 'Two towels please.', room_id: 'R403', language: 'it', request_id: 'test-request-1'});
  assert.equal(h.calls[1].body.request_id, h.calls[0].body.request_id);
  assert.equal(h.control.read().pendingRequest, null);
  h.element('#message-input').value = 'One more towel.'; await h.control.sendMessage();
  assert.notEqual(h.calls[2].body.request_id, h.calls[1].body.request_id);
});

test('an in-flight send suppresses duplicates and its response cannot replace a newly opened replay', async () => {
  let finish;
  const h = setup({post: (path, body, snapshot) => new Promise(resolve => {
    finish = () => resolve({snapshot, request_id: body.request_id, request: {status: 'no_action'}});
  })});
  h.control.openGuestComposer();
  const pending = h.control.sendMessage(); await h.control.sendMessage();
  assert.equal(h.calls.length, 1);
  assert.equal(h.control.read().busy, true);
  assert.equal(h.element('#send-message').disabled, true);
  h.control.switchSource(true); finish(); await pending;
  assert.equal(h.control.read().state.source, 'historical_dataset');
  assert.equal(h.element('#message-form').hidden, true);
  assert.equal(h.control.read().busy, false);
  await h.control.sendMessage(); assert.equal(h.calls.length, 1);
});
