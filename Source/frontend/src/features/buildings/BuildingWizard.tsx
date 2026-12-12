import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { EditDialog, FormError, RoomsButton, Spinner } from '../../components'
import { allPages } from '../../shared/api'
import { useStaffText } from '../../shared/i18n/staff'
import { listRatePlans, newIdempotencyKey } from '../pricing/api'
import { BulkRoomsForm } from '../rooms/BulkRoomsDialog'
import { BuildingForm } from './BuildingForm'
import { BuildingSetupStep } from './BuildingSetupStep'
import { setupFromSource } from './building-setup'
import type { BuildingSetupDraft } from './building-setup'
import { createBuilding, getBuildingSettings, listBuildings, listServices } from './api'
import type { BuildingOverride, BuildingView, CreateBuildingInput } from './api'
import './buildings.css'

export function BuildingWizard({ onClose }: { onClose(created: boolean): void }) {
  const tr = useStaffText()
  const queryClient = useQueryClient()
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [sourceId, setSourceId] = useState<number | null>(null)
  const [details, setDetails] = useState<CreateBuildingInput | null>(null)
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [setupDraft, setSetupDraft] = useState<BuildingSetupDraft | null>(null)
  const [overrideDraft, setOverrideDraft] = useState<BuildingOverride[] | null>(null)
  const [created, setCreated] = useState<BuildingView | null>(null)
  const sent = useRef<{ payload: string; key: string } | null>(null)
  const sources = useQuery({ queryKey: ['buildings', 'wizard-sources'],
    queryFn: () => allPages(page => listBuildings({ page, limit: 100 })) })
  const sourceSetup = useQuery({ queryKey: ['buildings', 'wizard-source', sourceId], enabled: sourceId !== null,
    queryFn: async () => {
      const [services, rates, settings] = await Promise.all([
        allPages(page => listServices({ buildingId: sourceId!, page, limit: 100 })),
        allPages(page => listRatePlans({ buildingId: sourceId!, status: 'APPROVED', page, limit: 100 })),
        getBuildingSettings(sourceId!),
      ])
      const overrides = (Object.entries(settings) as Array<[BuildingOverride['key'], typeof settings[BuildingOverride['key']]]>)
        .flatMap(([key, entry]) => entry.source === 'BUILDING' && entry.value ? [{ key, value: entry.value }] : [])
      return { setup: setupFromSource(services, rates), overrides }
    },
  })
  const create = useMutation({ mutationFn: (input: CreateBuildingInput) => {
    const payload = JSON.stringify(input)
    if (sent.current?.payload !== payload) sent.current = { payload, key: newIdempotencyKey() }
    return createBuilding(input, sent.current.key)
  }, onSuccess: building => {
    setCreated(building)
    setStep(3)
    for (const key of [['buildings'], ['managers'], ['services'], ['rate-plans'], ['public']]) {
      void queryClient.invalidateQueries({ queryKey: key })
    }
  } })
  const finish = () => onClose(created !== null)
  const title = created ? `${tr('Đã tạo tòa')} ${created.code}` : tr('Thêm tòa nhà mới')
  const initialSetup = setupDraft ?? (sourceId === null ? { services: [], includeUtilityRates: true, utilityRates: [] } : sourceSetup.data?.setup)
  const initialOverrides = overrideDraft ?? sourceSetup.data?.overrides ?? []

  return <EditDialog eyebrow={tr('Quản lý hệ thống')} title={title} closeLabel={tr('Đóng biểu mẫu')} onClose={finish}>
    <ol className="building-wizard-steps" aria-label={tr('Các bước tạo tòa')}>
      {['Thông tin tòa', 'Dịch vụ và giá', 'Danh sách phòng'].map((label, index) => <li key={label} aria-current={step === index + 1 ? 'step' : undefined}>
        <span>{index + 1}</span> {tr(label)}
      </li>)}
    </ol>
    {step === 1 && <>
      {sources.isError && <FormError>{sources.error.message}</FormError>}
      <BuildingForm initialValues={details ?? undefined} initialPhotoFile={photoFile} sources={sources.data ?? []} sourceId={sourceId}
        onSourceChange={id => { if (id !== sourceId) { setSetupDraft(null); setOverrideDraft(null) } setSourceId(id) }}
        onNext={(input, file) => { setDetails(input); setPhotoFile(file); setStep(2) }} onCancel={finish} />
    </>}
    {step === 2 && details && <>
      {sourceId !== null && sourceSetup.isPending && <Spinner block label={tr('Đang tải thiết lập của tòa nguồn')} />}
      {sourceId !== null && sourceSetup.isError && <div className="buildings-state"><FormError>{sourceSetup.error.message}</FormError>
        <RoomsButton type="button" variant="outline" onClick={() => void sourceSetup.refetch()}>{tr('Thử lại')}</RoomsButton>
        <RoomsButton type="button" variant="outline" onClick={() => setStep(1)}>{tr('Quay lại')}</RoomsButton></div>}
      {initialSetup && <BuildingSetupStep key={sourceId ?? 'blank'} initial={initialSetup} initialOverrides={initialOverrides}
        onBack={(draft, overrides) => { setSetupDraft(draft); setOverrideDraft(overrides); setStep(1) }}
        onCreate={async (payload, draft, overrides) => { setSetupDraft(draft); setOverrideDraft(overrides); await create.mutateAsync({ ...details, ...payload }) }} />}
    </>}
    {step === 3 && created && <>
      <p className="building-wizard-created" role="status">{tr('Tòa đã được tạo; bạn có thể thêm phòng ngay hoặc để sau.')}</p>
      {created.isActive ? <BulkRoomsForm buildingId={created.id} cancelLabel={tr('Để sau')} onSaved={finish} onCancel={finish} />
        : <><p>{tr('Tòa đang khóa. Hãy mở khóa trước khi thêm phòng.')}</p><RoomsButton type="button" onClick={finish}>{tr('Để sau')}</RoomsButton></>}
    </>}
  </EditDialog>
}
