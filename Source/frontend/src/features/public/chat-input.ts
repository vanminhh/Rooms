import type { ClipboardEvent, KeyboardEvent } from 'react'

// A handled Enter belongs to the mention picker or the active IME.
export function chatKeyDown(event: KeyboardEvent<HTMLFormElement>) {
  const field = event.target as HTMLTextAreaElement
  if (event.defaultPrevented || event.key !== 'Enter' || field.tagName !== 'TEXTAREA' ||
      event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return
  event.preventDefault()
  if (event.ctrlKey) {
    if (field.maxLength >= 0 && field.value.length - (field.selectionEnd - field.selectionStart) >= field.maxLength) return
    field.setRangeText('\n', field.selectionStart, field.selectionEnd, 'end')
    field.dispatchEvent(new Event('input', { bubbles: true }))
  } else if (!event.repeat) {
    event.currentTarget.requestSubmit()
  }
}

export function pastedPhotos(event: ClipboardEvent<HTMLFormElement>) {
  const data = event.clipboardData
  if (!data) return []
  const files = Array.from(data.files ?? [])
  if (!files.length) {
    for (const item of Array.from(data.items ?? [])) {
      const file = item.kind === 'file' ? item.getAsFile() : null
      if (file) files.push(file)
    }
  }
  const images = files.filter(file => file.type.startsWith('image/'))
  if (images.length) event.preventDefault()
  return images
}
