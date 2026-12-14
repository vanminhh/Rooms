import { useEffect, useRef, useState, useSyncExternalStore, type ReactElement } from 'react'
import { useReducedMotion } from '../../components/useReducedMotion'
import { useI18n } from '../../shared/i18n'

const breakpoints = ['(max-width: 620px)', '(max-width: 930px)']

function subscribeWidth(update: () => void) {
  const queries = breakpoints.map(query => window.matchMedia(query))
  queries.forEach(query => query.addEventListener('change', update))
  return () => queries.forEach(query => query.removeEventListener('change', update))
}

function cardsPerPage() {
  const match = breakpoints.findIndex(query => window.matchMedia(query).matches)
  return match < 0 ? 3 : match + 1
}

export function HomeVacancyCarousel({ children, previewOpen }: { children: ReactElement[]; previewOpen: boolean }) {
  const { t } = useI18n()
  const width = useSyncExternalStore(subscribeWidth, cardsPerPage, () => 3)
  const reducedMotion = useReducedMotion()
  const [{ page, previous }, setSlide] = useState<{ page: number; previous: number | null }>({ page: 0, previous: null })
  const [paused, setPaused] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [inView, setInView] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const pages = Math.ceil(children.length / width)
  const current = Math.min(page, Math.max(0, pages - 1))
  const offset = Math.min(current * width, Math.max(0, children.length - width))
  const oldOffset = previous === null ? 0 : Math.min(previous * width, Math.max(0, children.length - width))
  const changed = previous !== null && current !== previous
  function selectPage(next: number) {
    if (next !== current) setSlide({ page: next, previous: current })
  }
  useEffect(() => {
    if (!root.current || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting))
    observer.observe(root.current)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (pages < 2 || reducedMotion || paused || hovered || focused || previewOpen || !inView) return
    const timer = window.setInterval(() => {
      if (!document.hidden) setSlide({ page: (current + 1) % pages, previous: current })
    }, 2646 + (changed ? 2000 : 0))
    return () => window.clearInterval(timer)
  }, [current, changed, pages, reducedMotion, paused, hovered, focused, previewOpen, inView])

  return <div ref={root} className="home-vacancy-carousel"
    onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
    onFocus={() => setFocused(true)} onBlur={event => setFocused(event.currentTarget.contains(event.relatedTarget))}>
    <div className="home-vacancy-track">
      <div key={current} className="home-vacancies-grid" data-lift={changed || undefined}>{children.slice(offset, offset + width)}</div>
      {changed && !reducedMotion && <LeavingCards key={'from-' + previous} cards={children.slice(oldOffset, oldOffset + width)} />}
      {pages > 1 && <>
        <button type="button" className="home-vacancy-arrow is-previous" aria-label={t('home.vacant.previous')}
          onClick={() => selectPage((current + pages - 1) % pages)}><span aria-hidden="true">‹</span></button>
        <button type="button" className="home-vacancy-arrow is-next" aria-label={t('home.vacant.next')}
          onClick={() => selectPage((current + 1) % pages)}><span aria-hidden="true">›</span></button>
      </>}
    </div>
    {pages > 1 && <div className="home-vacancy-pagination">
      {Array.from({ length: pages }, (_, index) => <button key={index} type="button"
        className="home-vacancy-dot" aria-label={t('rooms.list.page', { page: index + 1, total: pages })}
        aria-current={current === index ? 'page' : undefined} onClick={() => selectPage(index)} />)}
      {!reducedMotion && <button type="button" className="home-vacancy-playback"
        title={t(paused ? 'home.vacant.resume' : 'home.vacant.pause')} onClick={() => setPaused(!paused)}>
        <span className="rooms-visually-hidden">{t(paused ? 'home.vacant.resume' : 'home.vacant.pause')}</span>
        <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <path d={paused ? 'M4 2.5 13 8l-9 5.5z' : 'M4 2.5h2.5v11H4zm5.5 0H12v11H9.5z'} />
        </svg>
      </button>}
    </div>}
  </div>
}

function LeavingCards({ cards }: { cards: ReactElement[] }) {
  const [finished, setFinished] = useState(false)
  return finished ? null : <div className="home-vacancies-grid home-vacancies-leaving" inert aria-hidden="true"
    onAnimationEnd={event => { if (event.target === event.currentTarget) setFinished(true) }}>
    {cards}
  </div>
}
