import { useEffect, useState, type ReactNode } from 'react'
import { useLocation, useNavigationType } from 'react-router'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { ElevatedCard, FilterChip, RoomsButton, TextField } from '../../components'
import { publicContactEmail, usePublicContact } from '../../features/auth/usePublicContact'
import { mapDirections, mapEmbed, publicBuildingAddress, usePublicBuildings } from '../../features/public/usePublicBuildings'
import type { PublicBuildingLocation } from '../../features/public/api'
import { usePublicInquiry } from '../../features/public/usePublicInquiry'
import { InquiryReceipt } from '../../features/public/InquiryReceipt'
import { useI18n } from '../../shared/i18n'
import '../../features/public/public-contact.css'

const topics = ['rent', 'technical', 'contract', 'feedback'] as const
type Topic = typeof topics[number]
type ContactValues = { fullName: string; phone: string; email: string; topic: Topic; message: string; buildingCode: string }

export function PublicContactPage() {
  const { t, lang } = useI18n()
  const navigation = useNavigationType()
  const { hash } = useLocation()
  useEffect(() => {
    if (navigation === 'PUSH' && !hash) window.scrollTo(0, 0)
  }, [navigation, hash])
  const contact = usePublicContact()
  const buildingDirectory = usePublicBuildings()
  const buildings = buildingDirectory.data ?? []
  const withCoordinates = buildings.filter(item => item.latitude != null && item.longitude != null)
  const [locationCode, setLocationCode] = useState('')
  const location = withCoordinates.find(item => item.code === locationCode) ?? withCoordinates[0]
  return <div className="public-contact-page">
    <header className="public-contact-intro">
      <div><p className="public-contact-eyebrow">{t('contact.page.eyebrow')}</p>
        <h1>{t('contact.page.title')}</h1><p className="public-contact-lead">{t('contact.page.intro')}</p></div>
      <div className="public-contact-support"><ContactIcon kind="support" /><div><strong>{t('contact.page.support')}</strong><span>{t('contact.page.supportNote')}</span></div></div>
    </header>
    <section className="public-contact-departments" aria-label={t('contact.page.departments')}>
      {topics.map(topic => <ElevatedCard key={topic} className="public-contact-department">
        <ContactIcon kind={topic} />
        <h2>{t(`contact.topic.${topic}`)}</h2><p>{t(`contact.description.${topic}`)}</p>
        {contact.data?.phone ? <a className="rooms-button rooms-button--outline public-contact-phone" href={`tel:${contact.data.phone}`} aria-label={`${t(`contact.topic.${topic}`)} · ${contact.data.phone}`}><ContactIcon kind="phone" />{contact.data.phone}</a>
          : <a className="rooms-button rooms-button--outline public-contact-phone" href="#tu-van">{t('contact.form.title')}</a>}
      </ElevatedCard>)}
    </section>
    {contact.isPending && <p className="public-contact-status" role="status">{t('home.contact.loading')}</p>}
    {contact.isError && <p className="public-contact-status" role="alert">{t('home.contact.error')} <RoomsButton variant="outline" onClick={() => void contact.refetch()}>{t('common.retry')}</RoomsButton></p>}
    <div className="public-contact-columns">
      <ElevatedCard className="public-contact-form-panel"><ContactInquiryForm buildings={buildings} /></ElevatedCard>
      <aside className="public-contact-details" aria-label={t('nav.contact')}>
        <ElevatedCard className="public-contact-address"><ContactIcon kind="email" /><div><h2>{t('contact.details.email')}</h2><a href={`mailto:${publicContactEmail}`}>{publicContactEmail}</a><p>{t('contact.details.emailNote')}</p></div></ElevatedCard>
        {buildingDirectory.isPending && <p role="status">{t('buildings.directory.loading')}</p>}
        {buildingDirectory.isError && <div role="alert"><p>{t('buildings.directory.error')}</p>
          <RoomsButton variant="outline" onClick={() => void buildingDirectory.refetch()}>{t('common.retry')}</RoomsButton></div>}
        {buildings.map(building => <ElevatedCard key={building.code} className="public-contact-address">
          <ContactIcon kind="pin" /><div><h2>{t('contact.details.building', { name: building.name })}</h2>
            <p>{publicBuildingAddress(building)}</p>{building.latitude != null && building.longitude != null && <button type="button" className="public-contact-map-link" onClick={() => setLocationCode(building.code)} aria-pressed={location?.code === building.code}>{t('contact.details.onMap')} <span aria-hidden="true">↗</span></button>}
          </div>
        </ElevatedCard>)}
        {location && <div className="public-contact-map">
          <div className="public-contact-map-filters" role="group" aria-label={t('areas.chooseBuilding')}>
            {withCoordinates.map(building => <FilterChip key={building.code} selected={location.code === building.code} onClick={() => setLocationCode(building.code)}>{building.name}</FilterChip>)}
          </div>
          <iframe key={location.code} title={t('contact.details.mapTitle', { name: location.name })} src={mapEmbed(location, lang) ?? undefined} loading="lazy" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />
          <a href={mapDirections(location) ?? undefined} target="_blank" rel="noreferrer">{t('contact.details.directions')} <span aria-hidden="true">↗</span></a>
        </div>}
      </aside>
    </div>
  </div>
}

function ContactInquiryForm({ buildings }: { buildings: PublicBuildingLocation[] }) {
  const { t } = useI18n()
  const inquiry = usePublicInquiry()
  const [buildingId, setBuildingId] = useState('')
  const missingBuilding = !!buildingId && !buildings.some(building => String(building.id) === buildingId)
  const schema = z.object({
    buildingCode: z.string().refine(value => !value || buildings.some(building => String(building.id) === value), t('inquiry.buildingUnavailable')),
    fullName: z.string().trim().min(1, t('contact.form.required')).max(100),
    phone: z.string().trim().regex(/^0[0-9]{9}$/, t('auth.validation.phone')),
    email: z.string().trim().max(255).pipe(z.union([z.literal(''), z.email({ error: t('contact.form.invalidEmail') })])),
    topic: z.enum(topics), message: z.string().trim().max(2000),
  })
  const { register, handleSubmit, formState: { errors } } = useForm<ContactValues>({
    resolver: zodResolver(schema), defaultValues: { fullName: '', phone: '', email: '', topic: 'rent', message: '', buildingCode: '' },
  })
  const buildingField = register('buildingCode')
  function submit(values: ContactValues) {
    const building = buildings.find(item => String(item.id) === values.buildingCode)
    return inquiry.send({
      source: 'CONTACT', customerName: values.fullName, phone: values.phone, topic: values.topic,
      buildingCode: building?.code, buildingId: building?.id, email: values.email || undefined, message: values.message || undefined,
    })
  }
  return <><form id="tu-van" className="public-contact-form" aria-labelledby="contact-form-title" noValidate onChange={inquiry.clearFeedback} onSubmit={handleSubmit(submit)}>
    <div><h2 id="contact-form-title">{t('contact.form.title')}</h2><p>{t('contact.form.intro')}</p></div>
    <div className="public-contact-form-fields">
      <TextField disabled={inquiry.status === 'sending'} {...register('fullName')} label={t('contact.form.name')} placeholder={t('home.invitation.name')} autoComplete="name" maxLength={100} required error={errors.fullName?.message} />
      <TextField disabled={inquiry.status === 'sending'} {...register('phone')} type="tel" label={t('contact.form.phone')} placeholder="09xxxxxxxx" autoComplete="tel" inputMode="numeric" maxLength={10} required error={errors.phone?.message} />
      <TextField disabled={inquiry.status === 'sending'} {...register('email')} type="email" label={t('auth.email')} placeholder="ban@example.com" autoComplete="email" maxLength={255} error={errors.email?.message} />
      <label className="rooms-field"><span className="rooms-field-label">{t('contact.form.topic')}</span><select disabled={inquiry.status === 'sending'} {...register('topic')} className="rooms-field-input">{topics.map(topic => <option key={topic} value={topic}>{t(`contact.topic.${topic}`)}</option>)}</select></label>
      <label className="rooms-field public-contact-building"><span className="rooms-field-label">{t('home.invitation.building')}</span>
        <select disabled={inquiry.status === 'sending'} {...buildingField} className="rooms-field-input" value={buildingId}
          onChange={event => { setBuildingId(event.target.value); void buildingField.onChange(event) }}>
          <option value="">{t('inquiry.noBuilding')}</option>
          {missingBuilding && <option value={buildingId} disabled>{t('inquiry.buildingUnavailable')}</option>}
          {buildings.map(building => <option key={building.id} value={String(building.id)}>{building.name}</option>)}
        </select>
        {(missingBuilding || errors.buildingCode) && <small role="alert">{t('inquiry.buildingUnavailable')}</small>}
      </label>
      <label className="rooms-field public-contact-message"><span className="rooms-field-label">{t('contact.form.message')}</span><textarea disabled={inquiry.status === 'sending'} {...register('message')} className="rooms-field-input" rows={5} maxLength={2000} placeholder={t('contact.form.messagePlaceholder')} /></label>
    </div>
    <div className="public-contact-form-actions"><RoomsButton type="submit" disabled={inquiry.status === 'sending' || inquiry.status === 'sent'}>{t(inquiry.status === 'sending' ? 'inquiry.sending' : 'inquiry.send')} <span aria-hidden="true">→</span></RoomsButton><span>{t('contact.form.privacy')}</span></div>
    {inquiry.status === 'error' && <p className="public-contact-status" role="alert">{inquiry.error}</p>}
  </form>{inquiry.receipt && <InquiryReceipt inquiry={inquiry.receipt} onClose={inquiry.dismiss} />}</>
}

function ContactIcon({ kind }: { kind: Topic | 'support' | 'email' | 'pin' | 'phone' }) {
  const paths: Record<typeof kind, ReactNode> = {
    rent: <><path d="M4 21V7h10v14M14 11h6v10M2 21h20M7 10h4m-4 4h4m-4 4h4m6-4h1m-1 4h1M7 7V3h4v4" /></>,
    technical: <path d="m14 7 3 3 4-4a7 7 0 0 1-9 9l-6 6-3-3 6-6a7 7 0 0 1 9-9l-4 4Z" />,
    contract: <><path d="M6 3h12v18H6zM9 7h6m-6 4h6m-6 4h4" /><path d="m15 18 2 2 4-4" /></>,
    feedback: <><path d="M3 4h18v13H9l-6 4V4Z" /><path d="M7 8h10M7 12h7" /></>,
    support: <><path d="M4 13v-2a8 8 0 0 1 16 0v6a3 3 0 0 1-3 3h-3" /><path d="M4 12h3v6H4zM17 12h3v6h-3z" /></>,
    email: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 6 9 7 9-7" /></>,
    pin: <><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 0 1 14 0Z" /><circle cx="12" cy="10" r="2" /></>,
    phone: <path d="m5 3 4 4-2 3a16 16 0 0 0 7 7l3-2 4 4-2 3C10 21 3 14 2 5l3-2Z" />,
  }
  return <span className="public-contact-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">{paths[kind]}</svg></span>
}
