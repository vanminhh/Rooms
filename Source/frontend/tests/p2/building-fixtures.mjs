// Test data represents the five legacy buildings and is served through PUB-08.
export const PUBLIC_BUILDINGS_FIXTURE = [
  { id: 1, code: 'CG01', name: 'Cầu Giấy', address: '1 Xuân Thủy', ward: 'Dịch Vọng', district: 'Cầu Giấy', latitude: 21.034883, longitude: 105.787744, photoUrl: '/images/cau-giay/exterior.jpg' },
  { id: 2, code: 'DD01', name: 'Đống Đa', address: '2 Tây Sơn', ward: 'Quang Trung', district: 'Đống Đa', latitude: 21.011759, longitude: 105.823748, photoUrl: '/images/dong-da/exterior.jpg' },
  { id: 3, code: 'HM01', name: 'Hoàng Mai', address: '3 Giải Phóng', ward: 'Giáp Bát', district: 'Hoàng Mai', latitude: 20.980151, longitude: 105.841863, photoUrl: '/images/hoang-mai/exterior.jpg' },
  { id: 4, code: 'HD01', name: 'Hà Đông', address: '4 Quang Trung', ward: 'Quang Trung', district: 'Hà Đông', latitude: 20.974106, longitude: 105.776246, photoUrl: '/images/ha-dong/exterior.jpg' },
  { id: 5, code: 'TX01', name: 'Thanh Xuân', address: '5 Nguyễn Trãi', ward: 'Thanh Xuân', district: 'Thanh Xuân', latitude: 20.996897, longitude: 105.808322, photoUrl: '/images/thanh-xuan/exterior.jpg' },
].map(building => ({ ...building, legacyOriginCode: building.code }))
