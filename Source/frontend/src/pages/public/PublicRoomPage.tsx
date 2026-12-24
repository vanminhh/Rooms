import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router'
import { StatusBadge } from '../../components'
import { getPublicFilters, getPublicRoom, publicQueryKeys } from '../../features/public/api'
import type { PublicFiltersView, PublicRentedRoomDetail, PublicRoomDetail } from '../../features/public/api'
import { labelOf, roomAttributeFacts } from '../../features/public/attributes'
import { ContactCard } from '../../features/public/ContactCard'
import { EstimatePanel } from '../../features/public/EstimatePanel'
import { ListState } from '../../features/public/ListState'
import { RateTable } from '../../features/public/RateTable'
import { ViewingForm } from '../../features/public/ViewingForm'
import { ApiError } from '../../shared/api'
import { usePublicMoney } from '../../features/public/display-currency'
import { useI18n } from '../../shared/i18n'
import { NotFoundPage } from './NotFoundPage'
import { RoomDetailView } from './RoomDetailView'

// PUB-02: a room that is not public, or a bad id, shows the 404 page. No automatic retry, so a 404 shows at once.
export function PublicRoomPage() {
  const { lang, t } = useI18n()
  const { id } = useParams()
  const roomId = Number(id)
  const valid = Number.isSafeInteger(roomId) && roomId > 0
  const room = useQuery({
    queryKey: publicQueryKeys.roomInventory(roomId, lang),
    queryFn: () => getPublicRoom(roomId, true), enabled: valid, retry: false, refetchOnMount: 'always',
    refetchInterval: query => query.state.status === 'success' ? 60_000 : false,
  })
  const catalog = useQuery({ queryKey: [...publicQueryKeys.filters, lang], queryFn: getPublicFilters, enabled: room.isSuccess })
  if (!valid || (room.error instanceof ApiError && room.error.status === 404)) return <NotFoundPage />

  // The last visit may have cached a vacancy before another tenant rented the room.
  const checkingVacancy = room.isSuccess && !('status' in room.data) && !room.isFetchedAfterMount
  return <ListState
    status={checkingVacancy ? 'pending' : room.status}
    error={room.error}
    isEmpty={false}
    loadingLabel={t('rooms.list.loading')}
    emptyTitle=""
    onRetry={() => void room.refetch()}
  >
    {room.data && <RoomDetail room={room.data} catalog={catalog.data} catalogLoading={catalog.isPending} />}
  </ListState>
}

// This composition is deliberately thin: RoomDetailView is the single UI implementation used by both
// the real page and preview; these slots keep all API-aware components and money formatting unchanged.
// `catalog` (GET /public/filters) turns room types and building amenity codes into their labels; without it a code shows as is.
export function RoomDetail({ room, catalog, catalogLoading = false }: { room: PublicRoomDetail | PublicRentedRoomDetail; catalog?: PublicFiltersView; catalogLoading?: boolean }) {
  const { formatMoney } = usePublicMoney()
  const { lang, t } = useI18n()
  // While the labels load, the amenity codes wait too, so a raw code never flashes on screen.
  const amenities = catalogLoading ? [] : room.building.amenities.map(code => labelOf(code, catalog?.amenities, lang))
  const labelled = { ...room, building: { ...room.building, amenities } }
  const rented = 'status' in room
  return <RoomDetailView
    room={labelled}
    attributeFacts={roomAttributeFacts(room, catalog, catalogLoading, lang)}
    statusBadge={<StatusBadge tone={rented ? 'occupied' : 'available'}>{t(rented ? 'building.room.rented' : 'room.available')}</StatusBadge>}
    estimatePanel={rented ? null : <EstimatePanel monthlyEstimate={room.monthlyEstimate} deposit={room.deposit} estimate={room.estimate} />}
    rateTable={<RateTable rates={room.rates} upcomingRates={room.upcomingRates} waterMode={room.building.waterMode} rent={rented ? undefined : room.price} />}
    contactCard={<ContactCard contact={room.contact} />}
    viewingForm={rented ? null : <ViewingForm roomId={room.id} roomCode={room.code} buildingId={room.building.id} />}
    formatMoney={formatMoney}
  />
}
