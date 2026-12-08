import { useState } from 'react'
import { useI18n } from '../../shared/i18n'
import { publicBuildingLocations } from './building-locations'
import './home-resident-stories.css'

const stories = [
  { name: 'Minh Nhật', initials: 'MN', building: 'DD01', quote: 'home.stories.quote1' },
  { name: 'Thu Hằng', initials: 'TH', building: 'CG01', quote: 'home.stories.quote2' },
  { name: 'Quang Dũng', initials: 'QD', building: 'HM01', quote: 'home.stories.quote3' },
  { name: 'Mai Anh', initials: 'MA', building: 'HD01', quote: 'home.stories.quote4' },
  { name: 'Gia Huy', initials: 'GH', building: 'TX01', quote: 'home.stories.quote5' },
  { name: 'Lan Chi', initials: 'LC', building: 'DD01', quote: 'home.stories.quote6' },
  { name: 'Tuấn Minh', initials: 'TM', building: 'CG01', quote: 'home.stories.quote7' },
  { name: 'Khánh Linh', initials: 'KL', building: 'HM01', quote: 'home.stories.quote8' },
  { name: 'Ngọc Hà', initials: 'NH', building: 'HD01', quote: 'home.stories.quote9' },
  { name: 'Đức Anh', initials: 'ĐA', building: 'TX01', quote: 'home.stories.quote10' },
] as const satisfies ReadonlyArray<{
  name: string
  initials: string
  building: typeof publicBuildingLocations[number]['code']
  quote: `home.stories.quote${number}`
}>

export function HomeResidentStories() {
  const { t } = useI18n()
  const [paused, setPaused] = useState(false)
  const cards = stories.map(story => <figure key={story.quote} className="home-story">
    <span className="home-story-stars" aria-hidden="true">☆ ☆ ☆ ☆ ☆</span>
    <blockquote><p>“{t(story.quote)}”</p></blockquote>
    <figcaption>
      <span className="home-story-initials" aria-hidden="true">{story.initials}</span>
      <span><strong>{story.name}</strong><span className="home-story-attribution">
        {publicBuildingLocations.find(building => building.code === story.building)?.name} · {story.building}
      </span></span>
    </figcaption>
  </figure>)

  return <section className="home-resident-stories" aria-labelledby="home-stories-title" aria-describedby="home-stories-note">
    <header>
      <p className="rooms-eyebrow">{t('home.stories.eyebrow')}</p>
      <h2 id="home-stories-title">{t('home.stories.title')}</h2>
      <p id="home-stories-note">{t('home.stories.illustration')}</p>
    </header>
    <div className="home-stories-window" data-paused={paused}>
      <div className="home-stories-track">
        <div className="home-stories-group">{cards}</div>
        <div className="home-stories-group" aria-hidden="true">{cards}</div>
      </div>
    </div>
    <button type="button" className="home-stories-toggle" onClick={() => setPaused(!paused)}>
      {t(paused ? 'home.stories.resume' : 'home.stories.pause')}
    </button>
  </section>
}
