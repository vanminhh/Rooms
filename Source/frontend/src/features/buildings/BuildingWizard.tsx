import { useLayoutEffect, useRef, useState } from 'react'
import { useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { EditDialog, FormError, RoomsButton, Spinner } from '../../components'
import { allPages, ApiError } from '../../shared/api'
import { useStaffText } from '../../shared/i18n/staff'
import { useAuth } from '../../app/auth-context'
import { listRatePlans, newIdempotencyKey } from '../pricing/api'
import { BulkRoomsForm } from '../rooms/BulkRoomsDialog'
import { RatePlanList } from '../pricing/RatePlanList'
import { BuildingForm } from './BuildingForm'
import { BuildingSetupStep } from './BuildingSetupStep'
import type { BuildingSetupStepHandle, SetupPayload } from './BuildingSetupStep'
import { BuildingSettingsPanel } from './BuildingSettingsPanel'
import { ServicesPanel } from './ServicesPanel'
import { setupFromSource } from './building-setup'
import type { BuildingSetupDraft } from './building-setup'
import { canReplayBuildingCreate, clearBuildingCreate, pendingBuildingCreate, rememberBuildingCreate } from './building-create-recovery'
import type { BuildingCreateAttempt } from './building-create-recovery'
import { createBuilding, getBuildingSettings, listBuildings, listServices } from './api'
import type { BuildingOverride, BuildingView, CreateBuildingInput } from './api'
import './buildings.css'

export function BuildingWizard({ onClose }: { onClose(created: boolean): void }) {
  const tr = useStaffText()
  const { user } = useAuth()
  const actorId = user?.id ?? 0
  const queryClient = useQueryClient()
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [sourceId, setSourceId] = useState<number | null>(null)
  const [details, setDetails] = useState<CreateBuildingInput | null>(null)
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [setupDraft, setSetupDraft] = useState<BuildingSetupDraft | null>(null)
  const [overrideDraft, setOverrideDraft] = useState<BuildingOverride[] | null>(null)
  const [setupPayload, setSetupPayload] = useState<SetupPayload | null>(null)
  const [createError, setCreateError] = useState<ApiError | null>(null)
  const [created, setCreated] = useState<BuildingView | null>(null)
  const [visitedInfo, setVisitedInfo] = useState(false)
  const [visitedSetup, setVisitedSetup] = useState(false)
  const [visitedRooms, setVisitedRooms] = useState(false)
  const [editorVersion, setEditorVersion] = useState(0)
  const [uploading, setUploading] = useState(false)
  const [buildingConflict, setBuildingConflict] = useState(false)
  const [recovery, setRecovery] = useState<BuildingCreateAttempt | null>(() => pendingBuildingCreate(actorId))
  const [recoveryError, setRecoveryError] = useState('')
  const busy = useIsMutating() > 0 || uploading
  const setupStep = useRef<BuildingSetupStepHandle>(null)
  const activeStep = useRef<HTMLLIElement>(null)
  const lastStep = useRef(step)
  useLayoutEffect(() => {
    if (lastStep.current !== step && activeStep.current) {
      activeStep.current.closest('.rooms-edit-dialog-body')?.scrollTo?.(0, 0)
      activeStep.current.focus()
    }
    lastStep.current = step
  }, [step, recovery])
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
  const create = useMutation({ mutationFn: (attempt: BuildingCreateAttempt) => createBuilding(attempt.input!, attempt.key), onSuccess: building => {
    clearBuildingCreate(actorId)
    setRecovery(null)
    setCreated(building)
    setVisitedRooms(true)
    setStep(3)
    for (const key of [['buildings'], ['managers'], ['services'], ['rate-plans'], ['public']]) {
      void queryClient.invalidateQueries({ queryKey: key })
    }
  } })
  const reloadBuilding = useMutation({ mutationFn: async (id: number) => {
    const page = await listBuildings({ buildingId: id, includeInactive: true, limit: 1 })
    if (!page.data[0]) throw new Error(tr('Không tìm thấy tòa nhà'))
    return page.data[0]
  }, onSuccess: building => { setCreated(building); setBuildingConflict(false); setEditorVersion(version => version + 1) } })
  const checkRecovery = useMutation({ mutationFn: async (code: string) => {
    for (let page = 1; ; page++) {
      const result = await listBuildings({ includeInactive: true, page, limit: 100 })
      const { meta, data } = result
      const required = Math.min(meta.limit, Math.max(0, meta.total - (page - 1) * meta.limit))
      if (meta.page !== page || meta.limit < 1 || meta.total < 0 || data.length < required || data.length > meta.limit) {
        throw new Error(tr('Không tải đủ danh sách tòa. Vui lòng thử lại.'))
      }
      const match = data.find(building => building.code.toUpperCase() === code.trim().toUpperCase())
      if (match) return match
      if (page * meta.limit >= meta.total) return null
    }
  } })
  const finish = () => {
    if (busy) return
    if (recovery) void queryClient.invalidateQueries({ queryKey: ['buildings'] })
    onClose(created !== null)
  }
  const roomsStep = step === 3 && !recovery
  const title = created ? `${tr('Đã tạo tòa')} ${created.code}` : roomsStep
    ? `${tr('Quản lý hệ thống')} / ${tr('Thêm tòa nhà mới')}` : tr('Thêm tòa nhà mới')
  const eyebrow = roomsStep ? `${tr('Quản lý hệ thống')} › ${tr('Thêm tòa nhà mới')}` : tr('Quản lý hệ thống')
  const initialSetup = setupDraft ?? (sourceId === null ? { services: [], includeUtilityRates: true, utilityRates: [] } : sourceSetup.data?.setup)
  const initialOverrides = overrideDraft ?? sourceSetup.data?.overrides ?? []

  async function startCreate(input: CreateBuildingInput) {
    checkRecovery.reset()
    const attempt = rememberBuildingCreate(actorId, newIdempotencyKey(), input)
    try {
      return await create.mutateAsync(attempt)
    } catch (error) {
      // A clear client rejection of the original request cannot have committed.
      // Network/5xx/timeout outcomes may have committed, so resolve that request first.
      const rejected = error instanceof ApiError && error.code !== 'NETWORK_ERROR' && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429
      if (rejected) clearBuildingCreate(actorId)
      else { setRecoveryError(''); setRecovery(attempt) }
      throw error
    }
  }

  async function createFromDraft() {
    if (step !== 3 || !details || !setupPayload) return null
    setCreateError(null)
    try {
      return (await startCreate({ ...details, ...setupPayload })).id
    } catch (error) {
      if (error instanceof ApiError) setCreateError(error)
      return null
    }
  }

  async function retryCreate(attempt: BuildingCreateAttempt) {
    setRecoveryError('')
    try { await create.mutateAsync(attempt) }
    catch (error) { setRecoveryError(error instanceof Error ? error.message : tr('Không thể kiểm tra kết quả tạo tòa.')) }
  }

  function navigate(target: 1 | 2 | 3) {
    if (busy || target === step) return
    if (created) {
      if (target === 1) setVisitedInfo(true)
      if (target === 2) setVisitedSetup(true)
      setStep(target)
    } else if (step === 2 && target === 1) {
      if (setupStep.current) setupStep.current.goBack()
      else setStep(1)
    } else if (step === 3 && target < 3) setStep(target)
  }

  return <EditDialog className={`building-wizard-dialog${roomsStep ? ' building-wizard-dialog--rooms' : ''}`} eyebrow={eyebrow} title={title} closeLabel={tr('Đóng biểu mẫu')} onClose={finish}>
    {recovery ? <div className="building-setup">
      <p role="status">{tr('Chưa xác định được tòa đã được tạo hay chưa:')} <strong>{recovery.code}</strong>.</p>
      <p>{tr('Hãy kiểm tra kết quả hoặc xem danh sách tòa trước khi bắt đầu lại.')}</p>
      {!canReplayBuildingCreate(recovery) && <p>{tr('Không thể tự kiểm tra lại yêu cầu này. Hãy xem danh sách tòa trước khi tiếp tục.')}</p>}
      {recoveryError && <FormError>{recoveryError}</FormError>}
      {checkRecovery.isError && <FormError>{checkRecovery.error.message}</FormError>}
      {checkRecovery.isSuccess && (checkRecovery.data
        ? <p role="status">{tr('Đã tìm thấy tòa có mã này:')} <strong>{checkRecovery.data.code} · {checkRecovery.data.name}</strong> · {tr(checkRecovery.data.isActive ? 'Đang hoạt động' : 'Đã khóa')}. {tr('Hãy kiểm tra tòa này trước khi tạo tòa khác.')}</p>
        : <p role="status">{tr('Chưa tìm thấy tòa có mã này, kể cả tòa đã khóa. Yêu cầu cũ vẫn có thể đang xử lý; hãy kiểm tra lại trước khi tạo tòa khác.')}</p>)}
      {checkRecovery.isSuccess && <p>{tr('Nếu bỏ theo dõi, yêu cầu cũ vẫn có thể hoàn tất sau và tạo thêm tòa.')}</p>}
      <div className="building-setup-actions">
        {canReplayBuildingCreate(recovery) && <RoomsButton type="button" disabled={busy} onClick={() => void retryCreate(recovery)}>{tr('Thử kiểm tra kết quả')}</RoomsButton>}
        <RoomsButton type="button" variant="outline" disabled={busy} onClick={() => checkRecovery.mutate(recovery.code)}>{tr('Kiểm tra danh sách tòa')}</RoomsButton>
        <RoomsButton type="button" variant="outline" disabled={busy} onClick={finish}>{tr('Đóng để kiểm tra danh sách')}</RoomsButton>
        {checkRecovery.isSuccess && <RoomsButton type="button" variant="outline" disabled={busy} onClick={() => {
          clearBuildingCreate(actorId); checkRecovery.reset(); setRecovery(null); setCreateError(null); setStep(1)
        }}>{tr('Bỏ theo dõi yêu cầu và bắt đầu lại')}</RoomsButton>}
      </div>
    </div> : <>
    <ol className="building-wizard-steps" aria-label={tr('Các bước tạo tòa')}>
      {(['Thông tin tòa', 'Dịch vụ và giá', 'Danh sách phòng'] as const).map((label, index) => {
        const target = (index + 1) as 1 | 2 | 3
        const current = step === target
        const complete = !current && (target < step || (!!created && target < 3))
        const badge = <span className="building-wizard-number" aria-hidden="true">{complete ? '✓' : target}</span>
        const copy = roomsStep ? <span className="building-wizard-step-copy">
          <small>{tr('Bước')} {target} · {tr(current ? 'Đang chọn' : 'Đã xong')}</small>
          <span>{tr(label)}</span>
        </span> : tr(label)
        return <li key={label} aria-current={current ? 'step' : undefined} data-complete={complete || undefined} ref={current ? activeStep : undefined} tabIndex={current ? -1 : undefined}>
          {!current && (created || complete) ? <RoomsButton type="button" variant="outline" magnetic={false} className="building-wizard-step-button"
            aria-label={tr(label)} disabled={busy} onClick={() => navigate(target)}>{badge}{copy}</RoomsButton>
            : <div className="building-wizard-step-label">{badge}{copy}</div>}
        </li>
      })}
    </ol>
    {step === 1 && !created && <>
      {sources.isError && <FormError>{sources.error.message}</FormError>}
      <BuildingForm initialValues={details ?? undefined} initialPhotoFile={photoFile} sources={sources.data ?? []} sourceId={sourceId}
        onUploadingChange={setUploading}
        onSourceChange={id => { if (id !== sourceId) { setSetupDraft(null); setOverrideDraft(null); setCreateError(null) } setSourceId(id) }}
        onNext={(input, file) => { setDetails(input); setPhotoFile(file); setCreateError(null); setStep(2) }} onCancel={finish} />
    </>}
    {step === 2 && details && !created && <>
      {sourceId !== null && sourceSetup.isPending && <Spinner block label={tr('Đang tải thiết lập của tòa nguồn')} />}
      {sourceId !== null && sourceSetup.isError && <div className="buildings-state"><FormError>{sourceSetup.error.message}</FormError>
        <RoomsButton type="button" variant="outline" onClick={() => void sourceSetup.refetch()}>{tr('Thử lại')}</RoomsButton>
        <RoomsButton type="button" variant="outline" onClick={() => setStep(1)}>{tr('Quay lại')}</RoomsButton></div>}
      {initialSetup && <BuildingSetupStep key={sourceId ?? 'blank'} initial={initialSetup} initialOverrides={initialOverrides} waterMode={details.waterMode}
        navigationRef={setupStep} serverError={createError ?? undefined}
        onBack={(draft, overrides) => { setSetupDraft(draft); setOverrideDraft(overrides); setStep(1) }}
        onNext={(payload, draft, overrides) => {
          setSetupPayload(payload); setSetupDraft(draft); setOverrideDraft(overrides); setCreateError(null); setVisitedRooms(true); setStep(3)
        }} />}
    </>}
    {created && visitedInfo && <div hidden={step !== 1}>
      {buildingConflict && <div role="status"><p>{tr('Tòa đã thay đổi ở nơi khác. Tải lại sẽ bỏ các thay đổi chưa lưu ở bước này.')}</p>
        <RoomsButton type="button" variant="outline" disabled={busy} onClick={() => reloadBuilding.mutate(created.id)}>{tr('Tải lại thông tin tòa')}</RoomsButton>
        {reloadBuilding.isError && <FormError>{reloadBuilding.error.message}</FormError>}</div>}
      <BuildingForm key={`${created.id}:${editorVersion}`} building={created} onUploadingChange={setUploading} onConflict={() => setBuildingConflict(true)} onSaved={saved => {
        setCreated(saved); setBuildingConflict(false); setEditorVersion(version => version + 1); setStep(3)
      }} onCancel={() => { setEditorVersion(version => version + 1); setStep(3) }} />
    </div>}
    {created && visitedSetup && <div hidden={step !== 2}>
      <p className="building-wizard-created">{tr('Tòa đã được tạo. Những thay đổi dưới đây được lưu theo từng mục.')}</p>
      <ServicesPanel buildingId={created.id} canManage />
      <RatePlanList buildingId={created.id} />
      <BuildingSettingsPanel buildingId={created.id} />
      <RoomsButton type="button" variant="outline" disabled={busy} onClick={() => navigate(3)}>{tr('Quay lại danh sách phòng')}</RoomsButton>
    </div>}
    </>}
    {visitedRooms && <div className="building-wizard-rooms" hidden={step !== 3 || !!recovery}>
      {created && <p className="building-wizard-created" role="status">{tr('Tòa đã được tạo; bạn có thể thêm phòng ngay hoặc để sau.')}</p>}
      {!created && createError && <FormError>{Object.values(createError.fields ?? {}).join(' ') || createError.message}</FormError>}
      <BulkRoomsForm buildingId={created?.id} cancelLabel={tr('Để sau')} onSaved={() => onClose(true)} onCancel={finish}
        wizard={{ roomsAllowed: created?.isActive ?? details?.isActive !== false, onCreate: created ? undefined : createFromDraft,
          onBack: () => navigate(2), disabled: busy }} />
    </div>}
  </EditDialog>
}
