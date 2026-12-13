import { useState, type FormEvent } from 'react'
import { RoomsButton, TextField } from '../../components'
import { useI18n } from '../../shared/i18n'
import { publicContactEmail, usePublicContact } from '../auth/usePublicContact'
import { usePublicBuildings } from './usePublicBuildings'
import { usePublicInquiry } from './usePublicInquiry'
import { InquiryReceipt } from './InquiryReceipt'
import './home-viewing-invitation.css'

export function HomeViewingInvitation() {
  const { t } = useI18n()
  const { data: contact } = usePublicContact()
  const buildingDirectory = usePublicBuildings()
  const buildings = buildingDirectory.data ?? []
  const [buildingId, setBuildingId] = useState('')
  const missingBuilding = !!buildingId && !buildings.some(item => String(item.id) === buildingId)
  const zalo = contact?.zaloUrl?.startsWith('https://') ? contact.zaloUrl : null

  const inquiry = usePublicInquiry()

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const name = String(fields.get('fullName') ?? '').trim()
    const phone = String(fields.get('phone') ?? '').trim()
    const building = buildings.find(item => String(item.id) === buildingId)
    if (!name || !phone || !building) return
    void inquiry.send({ source: 'QUICK_VIEWING', customerName: name, phone, buildingCode: building.code, buildingId: building.id })
  }

  return <section id="dat-lich" className="home-viewing-invitation" aria-labelledby="home-invitation-title">
    <div className="home-viewing-panel">
      <div>
        <p className="rooms-eyebrow">{t('home.invitation.eyebrow')}</p>
        <h2 id="home-invitation-title">{t('home.invitation.title')}</h2>
        <p className="home-viewing-intro">{t('home.invitation.intro')}</p>
        <div className="home-viewing-channels">
          {contact?.phone && <a href={`tel:${contact.phone}`}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 13v-2a8 8 0 0 1 16 0v6a3 3 0 0 1-3 3h-3M4 12h3v6H5a2 2 0 0 1-2-2v-2a2 2 0 0 1 1-2Zm16 0h-3v6h2a2 2 0 0 0 2-2v-2a2 2 0 0 0-1-2Z" /></svg>
            {t('home.contact.call', { phone: contact.phone })}
          </a>}
          {zalo && <a href={zalo} target="_blank" rel="noreferrer">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h16v13H9l-5 4zM8 8h8m-8 4h5" /></svg>
            {t('home.contact.zalo')}
          </a>}
          {!contact?.phone && !zalo && <a href={`mailto:${publicContactEmail}`}>{publicContactEmail}</a>}
        </div>
      </div>
      <form className="home-viewing-form" aria-labelledby="home-quick-viewing" onChange={inquiry.clearFeedback} onSubmit={submit}>
        <h3 id="home-quick-viewing">{t('home.invitation.formTitle')}</h3>
        <TextField name="fullName" disabled={inquiry.status === 'sending'} autoComplete="name" required maxLength={100} pattern=".*\S.*"
          label={t('home.invitation.name')} placeholder={t('home.invitation.name')} />
        <TextField name="phone" disabled={inquiry.status === 'sending'} type="tel" autoComplete="tel" required pattern="0[0-9]{9}" title={t('auth.validation.phone')}
          label={t('home.invitation.phone')} placeholder={t('home.invitation.phone')} />
        <label className="home-viewing-location">
          <span className="rooms-visually-hidden">{t('home.invitation.building')}</span>
          <select className="rooms-field-input" name="building" disabled={inquiry.status === 'sending' || buildingDirectory.isPending || buildingDirectory.isError}
            value={buildingId} onChange={event => setBuildingId(event.target.value)} required>
            <option value="" disabled>{t('home.invitation.building')}</option>
            {missingBuilding && <option value={buildingId} disabled>{t('inquiry.buildingUnavailable')}</option>}
            {buildings.map(item => <option key={item.id} value={String(item.id)}>{item.name}</option>)}
          </select>
        </label>
        {missingBuilding && <small role="alert">{t('inquiry.buildingUnavailable')}</small>}
        {buildingDirectory.isPending && <small role="status">{t('buildings.directory.loading')}</small>}
        {buildingDirectory.isError && <div role="alert"><small>{t('buildings.directory.error')}</small>
          <RoomsButton type="button" variant="outline" onClick={() => void buildingDirectory.refetch()}>{t('common.retry')}</RoomsButton></div>}
        <RoomsButton type="submit" magnetic={false} disabled={inquiry.status === 'sending' || inquiry.status === 'sent' || buildingDirectory.isPending || buildingDirectory.isError}>{t(inquiry.status === 'sending' ? 'inquiry.sending' : 'inquiry.send')}</RoomsButton>
        {inquiry.status === 'error' && <small role="alert">{inquiry.error}</small>}
      </form>
    </div>
    {inquiry.receipt && <InquiryReceipt inquiry={inquiry.receipt} onClose={inquiry.dismiss} />}
  </section>
}
