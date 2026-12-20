import { chatRuns } from '../public/chat-runs'
import type { TeamMessage } from './team-api'

function senderKey(message: TeamMessage) {
  return message.kind !== 'TEXT' ? 'bot' : message.mine ? 'me' : `u${message.senderId ?? message.senderName}`
}

/** For each message: does it continue the run of the one before it? */
export function messageRuns(messages: readonly TeamMessage[], day: number): boolean[] {
  return chatRuns(messages.map(message => ({ createdAt: message.createdAt, sender: senderKey(message) })), day)
}
