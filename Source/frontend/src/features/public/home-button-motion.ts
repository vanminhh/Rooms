import type { FocusEvent, MouseEvent, PointerEvent } from 'react'

const controls = [
  '.home-hero-actions > *', '.public-search button[type="submit"]', '.home-promo-book',
  '.home-vacancy-cta', '.home-vacancy-pagination button',
  '.public-discovery-control', '.public-discovery-header .rooms-brand',
  '.public-discovery-search input', '.public-discovery-actions .notifications-toggle',
  '.public-discovery-actions .rooms-account-menu-toggle',
  '.home-model-levels button', '.home-model-views button', '.home-model-perspective',
  '.home-model-room-options button', '.home-model-unmodeled-rooms button',
  '.home-model-off-plan button', '.home-model-links a',
  '.home-viewing-form button[type="submit"]', 'footer .social-link',
].join(',')

export function playHomeButtonMotion(event: PointerEvent | FocusEvent | MouseEvent) {
  if (typeof Element === 'undefined' || !(event.target instanceof Element)) return
  const button = event.target.closest<HTMLElement>(controls)
  if (!button || button.matches(':disabled, [aria-disabled="true"]')) return
  if (event.type === 'pointerover' && ('pointerType' in event && event.pointerType !== 'mouse' ||
    'relatedTarget' in event && event.relatedTarget instanceof Node && button.contains(event.relatedTarget))) return
  if (event.type === 'focus' && !button.matches(':focus-visible')) return
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  // Keep the card-wide link hit area stationary while its visible CTA moves.
  const surface = button.querySelector<HTMLElement>('.home-vacancy-cta-face') ?? button
  if (!surface.animate) return
  surface.getAnimations().filter(animation => animation.id === 'home-button-press').forEach(animation => animation.cancel())
  surface.animate([{ scale: '1' }, { scale: '.94' }, { scale: '1.025' }, { scale: '1' }],
    { id: 'home-button-press', duration: 319, easing: 'ease-in-out' })
}
