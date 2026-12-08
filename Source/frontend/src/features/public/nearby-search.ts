import { publicBuildingLocations } from './building-locations'

// Fixed POIs from OpenStreetMap contributors via Mapcarta. Each ID resolves at https://mapcarta.com/<id>.
export const landmarks = [
  { id: 'W1582895757', name: 'Đại học Thương mại (TMU)', latitude: 21.03657, longitude: 105.77501 },
  { id: 'W199150831', name: 'Đại học Ngoại thương (FTU)', latitude: 21.02259, longitude: 105.80518 },
  { id: 'W821395356', name: 'Đại học Thủy lợi (TLU)', latitude: 21.00669, longitude: 105.82577 },
  { id: 'W704159203', name: 'Đại học Dược Hà Nội', latitude: 21.02116, longitude: 105.85875 },
  { id: 'W480680319', name: 'Học viện Công nghệ Bưu chính Viễn thông (PTIT)', latitude: 20.98096, longitude: 105.78708 },
  { id: 'W621979168', name: 'Học viện An ninh nhân dân', latitude: 20.98075, longitude: 105.79198 },
  { id: 'W1077033612', name: 'Học viện Y Dược học cổ truyền Việt Nam', latitude: 20.98469, longitude: 105.79239 },
  { id: 'W1248223562', name: 'Trường Quản trị và Kinh doanh – ĐHQGHN (HSB)', latitude: 21.03798, longitude: 105.78138 },
  { id: 'N11609443059', name: 'Đại học Kinh tế – ĐHQGHN (UEB)', latitude: 21.03797, longitude: 105.78287 },
  { id: 'W826025419', name: 'Học viện Ngân hàng – nhà E1', latitude: 21.01016, longitude: 105.82847 },
  { id: 'W158465671', name: 'Đại học Bách khoa Hà Nội – nhà D7 (HUST)', latitude: 21.00409, longitude: 105.84491 },
  { id: 'W218625367', name: 'Bệnh viện Bạch Mai', latitude: 21.00181, longitude: 105.8394 },
  { id: 'W438373210', name: 'Bệnh viện Đại học Y Hà Nội', latitude: 21.00213, longitude: 105.83038 },
  { id: 'W881184688', name: 'Bệnh viện Quân y 103', latitude: 20.96763, longitude: 105.79002 },
  { id: 'W199148844', name: 'Bệnh viện Phụ sản Hà Nội', latitude: 21.02682, longitude: 105.80746 },
  { id: 'W896079120', name: 'Bệnh viện E', latitude: 21.05043, longitude: 105.78838 },
  { id: 'W163711327', name: 'Bệnh viện Đa khoa Đống Đa', latitude: 21.01556, longitude: 105.8268 },
  { id: 'N9875885617', name: 'Bệnh viện Tuệ Tĩnh', latitude: 20.98461, longitude: 105.79285 },
  { id: 'W1582895889', name: 'Bệnh viện đa khoa Y học cổ truyền Hà Nội', latitude: 21.03469, longitude: 105.77946 },
  { id: 'W199148846', name: 'Bệnh viện Nhi Trung ương – Đê La Thành', latitude: 21.02491, longitude: 105.80837 },
  { id: 'W1192868591', name: 'Bệnh viện Lão khoa Trung ương', latitude: 21.00363, longitude: 105.8396 },
  { id: 'W914749544', name: 'Bệnh viện Đa khoa Hà Đông', latitude: 20.97135, longitude: 105.77447 },
  { id: 'W704147393', name: 'Bệnh viện Mắt Hà Nội', latitude: 21.02408, longitude: 105.8503 },
  { id: 'W1327061631', name: 'Keangnam Landmark 72', latitude: 21.01738, longitude: 105.78402 },
  { id: 'W727570329', name: 'Lotte Center Hà Nội', latitude: 21.03227, longitude: 105.81261 },
  { id: 'W846122944', name: 'Charmvit Tower', latitude: 21.00779, longitude: 105.79713 },
  { id: 'W1582527713', name: 'Indochina Plaza Hanoi (IPH)', latitude: 21.036, longitude: 105.78246 },
  { id: 'W853340548', name: 'PVI Tower', latitude: 21.02405, longitude: 105.78895 },
  { id: 'N8746891269', name: 'Tòa nhà Handiresco', latitude: 21.02925, longitude: 105.83676 },
  { id: 'W840982447', name: 'Capital Place', latitude: 21.03191, longitude: 105.814 },
  { id: 'N4171931890', name: 'Royal City – Nguyễn Trãi', latitude: 21.00228, longitude: 105.81605 },
]

export type Point = { latitude: number; longitude: number }
export type NearbySearch = { id: string; point: Point; radius: number }

export function readNearby(params: URLSearchParams, current?: Point): NearbySearch | undefined {
  const id = params.get('near')
  const point = id === 'gps' ? current : landmarks.find(item => item.id === id)
  const raw = params.get('radius')
  if (!id || !point || !raw || !/^\d{1,2}$/.test(raw) || Number(raw) > 50 ||
    !Number.isFinite(point.latitude) || !Number.isFinite(point.longitude) ||
    Math.abs(point.latitude) > 90 || Math.abs(point.longitude) > 180) return
  return { id, point, radius: Number(raw) }
}

export function rankedBuildings(point: Point) {
  const rad = Math.PI / 180
  return publicBuildingLocations.flatMap(building => {
    const center = /!2d([\d.-]+)!3d([\d.-]+)/.exec(building.src)
    if (!center) return []
    const latitude = Number(center[2])
    const a = Math.sin((latitude - point.latitude) * rad / 2) ** 2 +
      Math.cos(latitude * rad) * Math.cos(point.latitude * rad) *
      Math.sin((Number(center[1]) - point.longitude) * rad / 2) ** 2
    return [{ ...building, km: 12742 * Math.asin(Math.sqrt(Math.min(1, a))) }]
  }).sort((a, b) => a.km - b.km)
}
