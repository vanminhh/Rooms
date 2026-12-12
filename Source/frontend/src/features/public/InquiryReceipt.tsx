import { useNavigate } from 'react-router'
import { EditDialog, RoomsButton } from '../../components'
import { handleInternalLinkClick } from '../../layouts/internal-links'
import { useI18n } from '../../shared/i18n'
import { usePublicBuildings } from './usePublicBuildings'
import type { Inquiry } from './usePublicInquiry'
import './inquiry-receipt.css'

export function InquiryReceipt({ inquiry, onClose }: { inquiry: Inquiry; onClose(): void }) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const { data: buildings = [] } = usePublicBuildings()
  const contact = inquiry.source === 'CONTACT'
  const building = buildings.find(item => item.code === inquiry.buildingCode)?.name
  const browse = <a className="rooms-button rooms-button--outline" href={contact ? '/timphong#phong-trong' : '/phong'}
    onClick={event => handleInternalLinkClick(event, navigate)}>
    {t(contact ? 'receipt.vacant' : 'receipt.more')}
  </a>
  const close = <RoomsButton onClick={onClose}>{t(contact ? 'receipt.close' : 'receipt.done')}</RoomsButton>
  return <div className="public-inquiry-receipt" data-source={inquiry.source}>
    <EditDialog title={t(contact ? 'receipt.contactTitle' : 'receipt.viewingTitle')} onClose={onClose} closeLabel={t('receipt.close')}>
      {contact ? <>
        <p>{t('receipt.contactBody')}</p>
        <dl><div><dt>{t('receipt.need')}</dt><dd>{t(`contact.topic.${inquiry.topic ?? 'rent'}`)}</dd></div>
          <div><dt>{t('receipt.guest')}</dt><dd>{inquiry.customerName} · {inquiry.phone}</dd></div></dl>
      </> : <p>{t('receipt.viewingIntro')} <strong>{building ?? inquiry.buildingCode}</strong>. {t('receipt.phoneIntro')} (<strong>{inquiry.phone}</strong>) {t('receipt.confirmTime')}</p>}
      <div className="inquiry-receipt-actions">{contact ? <>{browse}{close}</> : <>{close}{browse}</>}</div>
    </EditDialog>
  </div>
}
