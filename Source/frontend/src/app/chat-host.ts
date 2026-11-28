import { createContext } from 'react'

// While the welcome dialog is open, its interactive children must share the same focus boundary.
export const ChatHostContext = createContext<(element: HTMLDivElement | null) => void>(() => {})
