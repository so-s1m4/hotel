import {INTENT_ICON} from './icons.js';
import {messageForProposal} from './request-links.js';

const PENDING = new Set(['pending', 'pending_approval', 'pending_human_approval',
  'awaiting_approval', 'awaiting_consent', 'needs_review', 'pending_guest_consent']);
const supported = intent => Object.hasOwn(INTENT_ICON, intent);
const messageIntent = message => (message?.intents || [])
  .map(value => typeof value === 'string' ? value : value?.intent).find(supported) || 'unknown';

// A recorded pending decision may be shown without authorizing any live action.
export const isPendingProposal = proposal => PENDING.has(proposal?.status);
export const isActionableProposal = proposal => !proposal?.historical && isPendingProposal(proposal);

// Project only the currently displayed snapshot. Historical messages are the
// server's bounded, causal recent-message feed, not proof of an unresolved issue
// or a guest's physical presence. No wall-clock expiry or retained future state.
export function roomBubbles({rooms = [], proposals = [], messages = [], source} = {}) {
  const historical = source === 'historical_dataset';
  const newestMessages = new Map(messages.map(message => [message.room_id, message]));
  const newestPending = new Map();
  for (const proposal of proposals) {
    if (isPendingProposal(proposal)) newestPending.set(proposal.room_id, proposal);
  }
  const bubbles = [];
  for (const room of rooms) {
    const proposal = newestPending.get(room.id);
    if (proposal) {
      const message = messageForProposal(messages, proposal);
      bubbles.push({room: room.id,
        intent: supported(proposal.intent) ? proposal.intent : messageIntent(message), pending: true});
    } else if (historical ? newestMessages.has(room.id) : room.active_request_count > 0) {
      bubbles.push({room: room.id, intent: messageIntent(newestMessages.get(room.id)), pending: false});
    }
  }
  return bubbles;
}
