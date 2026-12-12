// The owner may copy an API URL instead of the key shown in Geoapify's dashboard.
// Extract the key at build time so the rest of the URL is not shipped in the app.
export function normalizeGeoapifyKey(value: string): string {
  const input = value.trim()
  if (input.startsWith('apiKey=')) return new URLSearchParams(input).get('apiKey')?.trim() ?? ''
  if (!/^https?:\/\//i.test(input)) return input
  try {
    const url = new URL(input)
    if (url.protocol !== 'https:' || (url.hostname !== 'geoapify.com' && !url.hostname.endsWith('.geoapify.com'))) return ''
    return url.searchParams.get('apiKey')?.trim() ?? ''
  } catch { return '' }
}
