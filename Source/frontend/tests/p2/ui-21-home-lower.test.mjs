import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// From the main app this is Source/frontend; from a draft folder each file is read from the draft when the draft has it.
const testRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const frontendRoot = existsSync(resolve(testRoot, 'package.json')) ? testRoot : resolve(testRoot, '..', '..')
const readSource = path => readFileSync(existsSync(resolve(testRoot, path)) ? resolve(testRoot, path) : resolve(frontendRoot, path), 'utf8')
const page = readSource('src/pages/public/PublicHomePage.tsx')
const card = readSource('src/features/public/RoomCard.tsx')
const areas = readSource('src/features/public/HomeBuildingAreas.tsx')
const invitation = readSource('src/features/public/HomeViewingInvitation.tsx')
const css = readSource('src/features/public/home-lower.css')
const publicLayout = readSource('src/layouts/PublicLayout.tsx')
const vi = readSource('src/shared/i18n/vi.ts')

test('UI-21/UI-02: phần dưới trang chủ dùng đủ câu chữ đã duyệt, không còn cam kết mẫu Stitch', () => {
  for (const text of [
    'Vì sao chọn ROOMS?', 'Chúng tôi tái định nghĩa căn hộ mini cho người đi làm',
    'Giá rõ ràng', 'Đặt lịch xem thông minh', 'Không gian riêng & tiện nghi', 'Kết nối thuận tiện',
    'Quy trình thuê phòng 3 bước', 'Trước khi bạn đến xem phòng',
  ]) assert.match(vi, new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  for (const key of ['home.reasons.title', 'home.reasons.intro', 'home.process.title']) {
    assert.match(page, new RegExp(`t\\('${key.replaceAll('.', '\\.')}\\'\\)`))
  }
  const reasons = vi.split('\n').filter(line => line.includes("'home.reasons.")).join('\n')
  for (const forbidden of ['Không phí ẩn', 'Không phụ phí ẩn', '24/7', 'trong 5 phút', 'trong 15 phút', 'Xem 3D', 'Hợp đồng điện tử']) {
    assert.doesNotMatch(reasons, new RegExp(forbidden))
  }
})

test('UI-21/PUB-01: phòng nổi bật giữ dữ liệu API, tiền qua formatMoney và CTA tới chi tiết phòng', () => {
  assert.match(page, /listFeaturedRooms/)
  assert.match(page, /ctaLabel=\{t\('home\.featured\.viewing'\)\}/)
  assert.match(card, /formatMoney\(room\.price\)/)
  assert.match(card, /to={`\/phong\/\${room\.id}`}/)
  assert.match(card, /t\('room\.area'\)/)
  assert.match(card, /t\('room\.floor'\)/)
  assert.match(card, /t\('room\.noPhoto'\)/)
})

test('UI-21/BLD-05/KIT-11: khu vực có id đích, số phòng API, ảnh minh họa đúng ba quận và URL lọc', () => {
  assert.match(page, /<HomeBuildingAreas/)
  assert.match(areas, /id="khu-vuc"/)
  assert.match(areas, /publicBuildingLocations\.map\(/)
  assert.match(areas, /new URLSearchParams\({ district }\)/)
  assert.match(areas, /districtImages\[district\]/)
  assert.match(areas, /<IllustrationLabel>\{t\('home\.illustration'\)\}<\/IllustrationLabel>/)
})

test('UI-21/BLD-04/UI-03: liên hệ lấy từ API và có đủ tải, lỗi, trống, có dữ liệu', () => {
  assert.match(publicLayout, /usePublicContact\(\)/)
  assert.match(publicLayout, /contact\.isPending/)
  assert.match(publicLayout, /contact\.isError/)
  assert.match(publicLayout, /email=\{publicContactEmail\}/)
  assert.doesNotMatch(page, /<SocialLinks|mailto:|tel:/)
  assert.match(page, /to="\/phong"/)
  assert.match(invitation, /id="dat-lich"/)
  assert.match(readSource('src/components/Navigation.tsx'), /faq && !home && <section id="dat-lich"/)
})

test('UI-40/UI-01: "Liên hệ" targets only the public footer, so the home page has no second id="lien-he"', () => {
  assert.doesNotMatch(page, /id="lien-he"/)
  assert.match(publicLayout, /<RoomsFooter id="lien-he"/)
})

test('UI-21/KIT-05: CSS đáp ứng 360 px, focus từ kit, hover theo khả năng và giảm chuyển động', () => {
  assert.match(css, /@media \(max-width: \d+px\)\s*\{\s*\.public-step-grid\s*\{\s*grid-template-columns: 1fr/)
  assert.match(css, /@media \(hover: hover\) and \(pointer: fine\)/)
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/)
  assert.doesNotMatch(css, /100vh|user-scalable\s*=\s*no|maximum-scale\s*=\s*1/)
  assert.doesNotMatch(css, /calc\(50%\s*-\s*50vw\)|calc\(50%\s*-\s*50dvw\)/)
})

