// Native selects and text fields can match :focus-visible after a pointer press.
export function trackFocusInput(doc: Document) {
  const root = doc.documentElement
  const capture = { capture: true }
  const pointer = () => root.setAttribute('data-pointer-focus', '')
  const keyboard = (event: KeyboardEvent) => {
    const navigation = ['Tab', 'Enter', 'Escape'].includes(event.key) || event.key.startsWith('Arrow')
    if (navigation || event.altKey || event.ctrlKey || event.metaKey) root.removeAttribute('data-pointer-focus')
  }
  doc.addEventListener('pointerdown', pointer, capture)
  doc.addEventListener('keydown', keyboard, capture)
  // Tabbing back from an iframe or the address bar can deliver only keyup here.
  doc.addEventListener('keyup', keyboard, capture)
  return () => {
    doc.removeEventListener('pointerdown', pointer, capture)
    doc.removeEventListener('keydown', keyboard, capture)
    doc.removeEventListener('keyup', keyboard, capture)
    root.removeAttribute('data-pointer-focus')
  }
}
