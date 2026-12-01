import { useI18n } from '../../shared/i18n'
import './home-resident-stories.css'

const stories = [
  { initials: 'MN', name: 'home.stories.minhNhat.name', quote: 'home.stories.minhNhat.quote', attribution: 'home.stories.minhNhat.attribution' },
  { initials: 'TH', name: 'home.stories.thuHang.name', quote: 'home.stories.thuHang.quote', attribution: 'home.stories.thuHang.attribution' },
  { initials: 'QD', name: 'home.stories.quangDung.name', quote: 'home.stories.quangDung.quote', attribution: 'home.stories.quangDung.attribution' },
] as const

export function HomeResidentStories() {
  const { t } = useI18n()
  return <section className="home-resident-stories" aria-labelledby="home-stories-title" aria-describedby="home-stories-note">
    <header>
      <p className="rooms-eyebrow">{t('home.stories.eyebrow')}</p>
      <h2 id="home-stories-title">{t('home.stories.title')}</h2>
      <p id="home-stories-note">{t('home.stories.illustration')}</p>
    </header>
    <div className="home-stories-grid">
      {stories.map(story => <figure key={story.initials} className="home-story">
        <span className="home-story-stars" aria-hidden="true">☆ ☆ ☆ ☆ ☆</span>
        <blockquote><p>“{t(story.quote)}”</p></blockquote>
        <figcaption>
          <span className="home-story-initials" aria-hidden="true">{story.initials}</span>
          <span><strong>{t(story.name)}</strong><span className="home-story-attribution">{t(story.attribution)}</span></span>
        </figcaption>
      </figure>)}
    </div>
  </section>
}
