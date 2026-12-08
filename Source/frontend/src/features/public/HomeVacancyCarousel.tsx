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
  const [page, setPage] = useState(0)
  const [paused, setPaused] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [inView, setInView] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const pages = Math.ceil(children.length / width)
  const current = Math.min(page, Math.max(0, pages - 1))
  const offset = Math.min(current * width, Math.max(0, children.length - width))
  useEffect(() => {
    if (!root.current || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting))
    observer.observe(root.current)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    if (pages < 2 || reducedMotion || paused || hovered || focused || previewOpen || !inView) return
    const timer = window.setInterval(() => {
      if (!document.hidden) setPage(p => (Math.min(p, pages - 1) + 1) % pages)
    }, 7000)
    return () => window.clearInterval(timer)
  }, [pages, reducedMotion, paused, hovered, focused, previewOpen, inView])

  return <div ref={root} className="home-vacancy-carousel"
    onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
    onFocus={() => setFocused(true)} onBlur={event => setFocused(event.currentTarget.contains(event.relatedTarget))}>
    <div className="home-vacancy-track">
      <div className="home-vacancies-grid">{children.slice(offset, offset + width)}</div>
      {pages > 1 && <>
        <button type="button" className="home-vacancy-arrow is-previous" aria-label={t('home.vacant.previous')}
          onClick={() => setPage((current + pages - 1) % pages)}><span aria-hidden="true">‹</span></button>
        <button type="button" className="home-vacancy-arrow is-next" aria-label={t('home.vacant.next')}
          onClick={() => setPage((current + 1) % pages)}><span aria-hidden="true">›</span></button>
      </>}
    </div>
    {pages > 1 && <div className="home-vacancy-pagination">
      {Array.from({ length: pages }, (_, index) => <button key={index} type="button"
        className="home-vacancy-dot" aria-label={t('rooms.list.page', { page: index + 1, total: pages })}
        aria-current={current === index ? 'page' : undefined} onClick={() => setPage(index)} />)}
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
