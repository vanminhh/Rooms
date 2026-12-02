import { createContext, createElement, useContext } from 'react'

// While the welcome dialog is open, its interactive children must share the same focus boundary.
export const ChatHostContext = createContext<(element: HTMLDivElement | null) => void>(() => {})

export function ChatPageMount() {
  return createElement('div', { className: 'support-chat-host', ref: useContext(ChatHostContext) })
}
