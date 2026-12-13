import { useCallback, useEffect, useRef, useState } from 'react'
import { FormError, RoomsButton, Spinner } from '../../components'
import { useStaffText } from '../../shared/i18n/staff'
import { findBuildingPoint, type BuildingPoint, type BuildingSearchResult } from './building-location'
import { createGeoapifyBuildingMap, BuildingMapError, type BuildingMapControls, type BuildingMapFailure } from './geoapify-building-map'

const HANOI: BuildingPoint = { latitude: 21.028511, longitude: 105.804817 }

function comparableWard(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().trim().replace(/^(phuong|xa)\s+/u, '')
}

export function BuildingLocationPicker({ address, ward = '', value, onChange, disabled, canOpen = true }: {
  address: string; ward?: string; value: BuildingPoint | null; onChange(value: BuildingPoint, normalizedAddress?: string): void; disabled?: boolean; canOpen?: boolean
}) {
  const tr = useStaffText()
  const [open, setOpen] = useState(false)
  const [point, setPoint] = useState<BuildingPoint>(value ?? HANOI)
  const [searchingFor, setSearchingFor] = useState<string | null>(null)
  const [locatedAddress, setLocatedAddress] = useState(value ? address.trim() : '')
  const [result, setResult] = useState<{ query: string; value: BuildingSearchResult } | null>(null)
  const [message, setMessage] = useState('')
  const [mapError, setMapError] = useState<BuildingMapFailure | null>(null)
  const [mapReady, setMapReady] = useState(false)
  const [mapVersion, setMapVersion] = useState(0)
  const canvas = useRef<HTMLDivElement>(null)
  const controls = useRef<BuildingMapControls | null>(null)
  const lastSearch = useRef(0)
  const searchVersion = useRef(0)
  const searchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const latestPoint = useRef(point)
  const selectedAddress = useRef(value ? address.trim() : '')
  const currentAddress = useRef(address.trim())
  const searching = searchingFor === address.trim()
  const awaitingLocation = !!address.trim() && locatedAddress !== address.trim()
  const located = result?.query === address.trim() ? result.value : null
  const wardMismatch = !!located?.mapWard && !!ward && comparableWard(located.mapWard) !== comparableWard(ward)

  useEffect(() => { currentAddress.current = address.trim() }, [address])
  useEffect(() => () => { searchVersion.current++; clearTimeout(searchTimer.current) }, [])
  const invalidateSearch = useCallback(() => { searchVersion.current++ }, [])

  const search = useCallback(async (query: string) => {
    if (!query || Date.now() - lastSearch.current < 1000) return
    const version = ++searchVersion.current
    lastSearch.current = Date.now(); setSearchingFor(query); setMessage('')
    try {
      const found = await findBuildingPoint(query)
      if (version !== searchVersion.current) return
      const next = found ? { latitude: found.latitude, longitude: found.longitude } : HANOI
      latestPoint.current = next; setPoint(next); controls.current?.setPoint(next)
      setResult(found ? { query, value: found } : null)
      setLocatedAddress(query)
      if (!found) setMessage(tr('Không tìm thấy địa chỉ, hãy kéo ghim tới vị trí tòa.'))
    } catch { if (version === searchVersion.current) { setResult(null); setLocatedAddress(query); setMessage(tr('Không thể tìm địa chỉ trên bản đồ.')) } }
    finally { if (version === searchVersion.current) setSearchingFor(null) }
  }, [tr])

  useEffect(() => {
    if (!open || !canvas.current) return
    let cancelled = false
    void createGeoapifyBuildingMap(canvas.current, latestPoint.current, {
      markerTitle: tr('Vị trí tòa nhà'),
      onReady: () => { if (!cancelled) { setMapError(null); setMapReady(true) } },
      onPending: () => { if (!cancelled) { setMapError(null); setMapReady(false) } },
      onError: reason => { if (!cancelled) { setMapReady(false); setMapError(reason) } },
      onMoveStart: () => {
        searchVersion.current++; clearTimeout(searchTimer.current); setSearchingFor(null); setLocatedAddress(currentAddress.current); setMessage('')
      },
      onMove: next => {
        searchVersion.current++; clearTimeout(searchTimer.current); setSearchingFor(null); setLocatedAddress(currentAddress.current); setMessage('')
        latestPoint.current = next; setPoint(next)
      },
    }).then(instance => {
      if (cancelled) { instance.destroy(); return }
      controls.current = instance
    }).catch(error => {
      if (!cancelled) { setMapReady(false); setMapError(error instanceof BuildingMapError ? error.reason : 'LOAD') }
    })
    return () => {
      cancelled = true; controls.current?.destroy(); controls.current = null; setMapReady(false)
    }
  }, [open, mapVersion, tr])

  useEffect(() => {
    const query = address.trim()
    if (!open || !mapReady || !query || locatedAddress === query || (value && selectedAddress.current === query)) return
    const delay = Math.max(1000, 1000 - (Date.now() - lastSearch.current))
    const timer = setTimeout(() => { void search(query) }, delay)
    searchTimer.current = timer
    return () => { clearTimeout(timer); invalidateSearch() }
  }, [address, invalidateSearch, locatedAddress, mapReady, open, search, value])

  function close() { searchVersion.current++; clearTimeout(searchTimer.current); setSearchingFor(null); setResult(null); setMessage(''); setOpen(false) }
  function nudge(latitude: number, longitude: number) {
    const next = {
      latitude: Number(Math.max(-90, Math.min(90, latestPoint.current.latitude + latitude)).toFixed(6)),
      longitude: Number(Math.max(-180, Math.min(180, latestPoint.current.longitude + longitude)).toFixed(6)),
    }
    searchVersion.current++; clearTimeout(searchTimer.current); setSearchingFor(null); setLocatedAddress(currentAddress.current); setMessage('')
    latestPoint.current = next; setPoint(next); controls.current?.setPoint(next)
  }

  const errorText = mapError === 'CONFIG' ? tr('Chưa cấu hình bản đồ. Vui lòng liên hệ quản trị viên.')
    : tr('Không thể tải bản đồ. Vui lòng thử lại.')

  return <div className="building-location-picker">
    <p className="rooms-field-label">{tr('Vị trí tòa nhà')}</p>
    {(value || !open) && <p className="building-location-value">{value
      ? <><span className="rooms-visually-hidden">{tr('Vị trí đã chọn')}: </span>{value.latitude.toFixed(6)}, {value.longitude.toFixed(6)}</>
      : tr('Chưa chọn vị trí')}</p>}
    {!open && <RoomsButton type="button" variant="outline" disabled={disabled || !canOpen} onClick={() => {
      latestPoint.current = value ?? HANOI; setPoint(value ?? HANOI)
      if (!value) { selectedAddress.current = ''; setLocatedAddress(''); setResult(null) }
      else { selectedAddress.current = address.trim(); setLocatedAddress(address.trim()) }
      setMapError(null); setOpen(true)
    }}>{tr('Chọn vị trí trên bản đồ')}</RoomsButton>}
    {open && <>
      <p>{tr('Nhập địa chỉ để tự tìm vị trí, sau đó kéo ghim tới đúng cổng tòa.')}</p>
      <RoomsButton type="button" variant="outline" disabled={disabled || searching || awaitingLocation || !mapReady || !address.trim()}
        onClick={() => void search(address.trim())}>{tr('Tìm trên bản đồ')}{searching && <Spinner label={tr('Đang tìm')} />}</RoomsButton>
      {message && <p role="status">{message}</p>}
      {located?.normalizedAddress && <p role="status">{tr('Địa chỉ bản đồ tìm được:')} <strong>{located.normalizedAddress}</strong></p>}
      {located && !located.normalizedAddress && <p role="status">{tr('Bản đồ chưa nhận diện đủ số nhà và đường; địa chỉ đã nhập sẽ được giữ lại.')}</p>}
      {wardMismatch && <p role="status">{tr('Phường/xã bản đồ tìm được khác phường/xã đã chọn:')} <strong>{located?.mapWard}</strong>. {tr('Tên trên bản đồ có thể là tên cũ; hãy kiểm tra trước khi xác nhận.')}</p>}
      {mapError && <FormError>{errorText}</FormError>}
      {mapError && <RoomsButton type="button" variant="outline" disabled={disabled} onClick={() => {
        setMapError(null); setMapReady(false); setMapVersion(version => version + 1)
      }}>{tr('Thử lại')}</RoomsButton>}
      <div ref={canvas} className="building-location-map" aria-label={tr('Bản đồ chọn vị trí')} />
      <p>{tr('Có thể dùng các nút mũi tên để dịch ghim từng bước khoảng 1 mét.')}</p>
      <div className="building-location-nudge" role="group" aria-label={tr('Điều chỉnh ghim bằng bàn phím')}>
        {([
          ['↑', 'Dịch ghim lên trên', 0.00001, 0],
          ['↓', 'Dịch ghim xuống dưới', -0.00001, 0],
          ['←', 'Dịch ghim sang trái', 0, -0.00001],
          ['→', 'Dịch ghim sang phải', 0, 0.00001],
        ] as const).map(([symbol, label, latitude, longitude]) =>
          <RoomsButton key={symbol} type="button" variant="outline" aria-label={tr(label)}
            disabled={disabled || !canOpen || searching || awaitingLocation || !mapReady || !!mapError}
            onClick={() => nudge(latitude, longitude)}>{symbol}</RoomsButton>)}
      </div>
      <div className="building-setup-actions"><RoomsButton type="button" disabled={disabled || !canOpen || searching || awaitingLocation || !mapReady || !!mapError} onClick={() => {
        selectedAddress.current = address.trim()
        const selected = latestPoint.current
        onChange({ latitude: Number(selected.latitude.toFixed(6)), longitude: Number(selected.longitude.toFixed(6)) }, located?.normalizedAddress); close()
      }}>{tr('Xác nhận vị trí')}</RoomsButton>
        <RoomsButton type="button" variant="outline" disabled={disabled} onClick={close}>{tr('Hủy')}</RoomsButton></div>
    </>}
  </div>
}
