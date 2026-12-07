# Go-live — tiến trình

File này giúp người hoặc agent mới vào biết ngay go-live đang ở đâu. Trạng thái từng task nằm trong [feature_go-live.md](feature_go-live.md) (`[ ]` / `[~]` / `[x]` / `[!]`). Ở đây chỉ ghi theo **điểm dừng ⏸**.

**Cách cập nhật.** Ở mỗi điểm dừng ⏸, trước khi báo cáo, agent sửa file này:
- đổi dòng của phần mình trong bảng;
- thêm một dòng vào nhật ký.

Cột "Commit" ghi hash do chủ dự án báo lại sau khi commit. Agent chỉ điền hash sau khi đã kiểm bằng `git log`.

Trạng thái: `chưa làm` · `đang làm` · `chờ commit` (đã dừng ở ⏸, chờ chủ dự án kiểm chứng) · `xong` · `kẹt` (ghi lý do) · `chờ quyết định` (cần câu trả lời Q-GL).

## Bảng tổng

| Phần | Ai làm | Trạng thái | Điểm dừng gần nhất | Commit | Việc tiếp theo | Ghi chú |
|---|---|---|---|---|---|---|
| GL-A Quyết định | chủ dự án | chưa làm | - | - | Trả lời Q-GL-1..10 | README.md §3 |
| GL-B Vá code | agent | xong | GL-05 | ae84fa6 | GL-06 chờ Q-GL-3 | Backend 2914/2914, frontend 1052/1052. |
| GL-C Webhook thật | agent | xong | GL-08 | c3c6fde | GL-09 dùng Vercel và Render | Backend và hai file bank e2e pass trên máy dev. |
| GL-D File deploy | agent | chờ commit | GL-12 | GL-11: 2fcd723 | GL-13: kiểm kê hạ tầng | Đã tổng kết bản demo. DEP-02 và diễn tập khôi phục còn mở. |
| GL-E Hạ tầng | chủ dự án + agent | chờ commit | GL-15 báo cáo demo | - | GL-16 nếu triển khai DB production | GL-14 đã đối chiếu tên biến trên Render và kết quả khởi động bản demo. |
| GL-F DB production | chủ dự án + agent | chưa làm | - | - | Sau GL-E | Hỏi trước mỗi thao tác trên DB |
| GL-G Chạy thử | agent + chủ dự án | chưa làm | - | - | Sau GL-C, GL-F | Có 1 lần chuyển khoản thật |
| GL-H Go-live, tháng đầu | chủ dự án + agent | chưa làm | - | - | Sau GL-G | |

## Nhật ký

| Ngày | Phần | Việc | Kết quả |
|---|---|---|---|
| 26/11/2026 | - | Lập kế hoạch và file task | README.md, feature_go-live.md, PROGRESS.md |
| 26/11/2026 | GL-B | GL-02 / DEP-04 | Build pass. Lint 0 lỗi, 4 cảnh báo ngoài phần sửa. Env 41/41. Hai test HTTP gặp EACCES trước khi tới API. Chờ kết quả toàn bộ test backend trên máy dev. |
| 26/11/2026 | GL-B | Hoàn tất GL-02 / DEP-04 | Ảnh kết quả từ chủ dự án: 145/145 file, 2911/2911 test pass trong 149,90 giây trên máy dev. |
| 26/11/2026 | GL-B | GL-04 / DEP-10 | Đã thêm health check. Build pass, lint 0 lỗi và 4 cảnh báo cũ. Kiểm tra qua Nest trong tiến trình trả đúng 200 và 503, cả hai có no-store. Supertest qua TCP bị EACCES trước khi tới API. Chờ kết quả chạy đầy đủ trên máy dev. |
| 26/11/2026 | GL-B | Sửa test GL-04 | Máy dev đạt 2912/2913, chỉ file prisma.service.spec.ts lỗi. Đã cập nhật assertion danh sách controller theo DEP-10, chạy lại file đạt 7/7. Chờ lượt toàn bộ sau sửa. |
| 26/11/2026 | GL-B | Hoàn tất GL-04 / DEP-10 | Chủ dự án xác nhận bộ test backend sau sửa đạt 146/146 file, 2913/2913 test trong 123,79 giây. |
| 26/11/2026 | GL-B | GL-05 kiểm tra production | Backend và frontend build thành công, frontend lint exit 0. Bản backend biên dịch thoát 1 khi thiếu JWT_SECRET. Khi đủ biến thử nghiệm, backend lắng nghe và đăng ký 5 cron: close-incidents, invoice-reminders, late-readings, monthly-invoice, room-price-sync. Cookie rt từ controller production với phiên giả lập có Path=/api/v1/auth, HttpOnly, Secure, SameSite=Lax. Kiểm tra khởi động dùng DB giả lập bằng địa chỉ không có dịch vụ, chỉ xác minh đăng ký cron. |


| 26/11/2026 | GL-B | GL-05 đạt kiểm thử sau sửa | Ảnh máy dev: 146/146 file, 2914/2914 test backend pass trong 133,72 giây. Frontend 1052/1052. Chờ commit. |
| 26/11/2026 | GL-C | GL-06 | Đã ghi nhận SePay và MB Bank, xác minh Q-04, cập nhật BANK-08. Chờ duyệt đặc tả và HMAC-SHA256. |
| 26/11/2026 | GL-C | Duyệt GL-06, triển khai GL-07 | Chủ dự án duyệt SePay HMAC-SHA256 cho MB Bank. Đã thêm adapter, lưu raw body để xác thực và dùng chung xử lý hóa đơn. |
| 26/11/2026 | GL-C | Nghiệm thu GL-07/08 | Chủ dự án xác nhận bộ backend và hai file bank e2e đã pass trên máy dev. Chờ commit. |

### GL-05 · Báo cáo reviewer độc lập, 26/11/2026

Reviewer Sonnet được cấu hình cho dự án gặp lỗi DNS (ENOTFOUND). Một reviewer độc lập khác đã đọc dải commit. Báo cáo tại thời điểm trước bản sửa:

**KẾT LUẬN: CHẶN**

Phạm vi: `4a577ea..bd50b51` · 17 tệp · +233/−21 dòng.

**Lỗi chặn**

1. `Source/backend/src/health.controller.ts:20` — Khi SELECT 1 thành công, một yêu cầu GET có If-None-Match khớp với ETag của phản hồi nhận 304 và thân rỗng. DEP-10 yêu cầu 200 và {"status":"ok"} (docs/spec/01-architecture.md:144). Express bật ETag mặc định (Source/backend/node_modules/express/lib/application.js:95), json() gọi send() (Source/backend/node_modules/express/lib/response.js:252) và send() đổi mã thành 304 khi req.fresh (:199). Nên ghi trực tiếp JSON bằng type('application/json').end(...) riêng cho route này và bổ sung test HTTP có If-None-Match để kiểm tra mã, thân phản hồi và số lần truy vấn DB.

**Nên sửa**

Source/backend/src/modules/auth/auth.service.ts:120 — Khi tra cứu người dùng gặp lỗi DB, mã hoàn lại lượt theo IP nhưng vẫn giữ lượt theo số điện thoại đã ghi ở dòng 105. Năm lần lỗi DB có thể khiến người dùng tiếp tục nhận 429 sau khi DB phục hồi. Hành vi theo số điện thoại đã tồn tại trước dải commit. Nên hoàn lại lượt của cả hai bộ đếm khi xác thực chưa đưa ra kết quả và bổ sung test cho tình huống DB phục hồi.

**Ghi chú**

Đây là lượt rà soát độc lập thay thế do dịch vụ reviewer Sonnet được chỉ định gặp lỗi DNS. Reviewer chỉ đọc mã và đặc tả, không chạy lại bộ test. Khuyến nghị chặn áp dụng cho GL-04. Chủ dự án quyết định nghiệm thu.

**Đã kiểm**

- GL-02 — main.ts, app.setup.ts, common/env.ts, các test cấu hình, auth.controller.ts, auth.service.ts, rate-limiter.ts và auth.login-proxy.spec.ts. Đối chiếu DEP-02, DEP-04, AUTH-04, AUTH-16 và A-08.
- GL-03 — Đối chiếu các biến môi trường mà mã chạy trong Source/backend/src/ đọc với Source/backend/.env.example cùng giá trị mặc định trong common/prisma/tx-timeout.ts.
- GL-04 — app.module.ts, health.controller.ts, health.controller.spec.ts, common/prisma/prisma.service.spec.ts, đường trả JSON trong Express, quyết định D-47 và đặc tả DEP-10. Hai test tại thời điểm review kiểm tra GET thông thường trên cả nhánh 200 và 503 (Source/backend/src/health.controller.spec.ts:27, :34).

**Xử lý sau review.** Đã sửa lỗi chặn của health check và bổ sung test request có If-None-Match. Hành vi bộ đếm số điện thoại khi DB lỗi là tồn tại cũ, ghi nhận để xử lý riêng.

**Kiểm tra sau sửa.** Bản build backend và lint pass (4 cảnh báo cũ). Qua router Nest trong tiến trình, ba request dùng ba lần SELECT 1 và lần lượt nhận 200, 200 với If-None-Match: *, 503 khi DB lỗi, tất cả no-store. Supertest qua TCP gặp EACCES ở cả ba request trước khi tới API. Bộ backend 2913/2913 thuộc bản trước khi thêm test mới.

**Frontend.** Hai lượt toàn bộ đầu đạt 1050/1052 rồi 1051/1052. Khi danh mục bộ lọc đến muộn, giá đang nhập có thể bị reset. Đã giữ dữ liệu form khi URL không sử dụng danh mục, thêm tình huống danh mục tải muộn vào test FE-P2-15 và cho test UI-03 chờ render trang 2.

Lượt frontend cuối sau sửa đạt 1052/1052 trong 291,40 giây, không skip, lint và build exit 0. Vite báo có chunk trên 500 kB.

### GL-07 và GL-08 · SePay MB Bank

Giữ adapter giả cho NODE_ENV=test, dùng SePay trong development và production. Không thay schema, cài dependency hoặc cấu hình tài khoản thật. Dùng giao dịch DB và khóa chống trùng hiện có, trả JSON cấp cao nhất sau khi ghi nhận. Chưa kích hoạt đối soát qua API v2.

Build pass. Lint 0 lỗi, 4 cảnh báo cũ. Bộ bank 19/20, test HTTP dừng trước handler do EACCES. Kiểm tra qua Nest trong tiến trình với body thật đọc từ stream cho 200 đúng JSON và 401 khi sai chữ ký. Bộ backend toàn phần trong workspace đạt 1530/2924 (1394 fail, 9 lỗi runtime). Hai file bank e2e chưa pass; truy vấn kiểm tra DB gặp lỗi kết nối. Chờ chạy trên máy dev.

**Báo cáo reviewer GL-06/07.** Reviewer Sonnet theo cấu hình gặp ENOTFOUND. Reviewer độc lập thay thế đưa ra báo cáo sau khi kiểm tra bản sửa.

**KẾT LUẬN: DUYỆT** bản sửa GL-06/07. Phạm vi rà soát gồm 15 tệp chưa commit, +285/−32 dòng tại thời điểm kiểm tra.

**Lỗi chặn:** Đã khắc phục phát hiện duy nhất. docs/spec/17-bank.md:35 ghi đúng điều kiện SePay gửi lại sau HTTP 500/503. docs/go-live/feature_go-live.md:81 yêu cầu bật tùy chọn và thử gửi lại sau 503 trong môi trường test của SePay.

**Nên sửa:** Không có đề xuất bổ sung.

**Đã kiểm:** Đối chiếu BANK-01..04, BANK-07/07a/08 với cấu hình Nest, controller, hai adapter, xử lý giao dịch và ba tệp kiểm thử mới. Đã rà soát xác thực chữ ký trên byte gốc, cửa sổ năm phút, điều kiện khớp hóa đơn, khóa chống ghi tiền hai lần và phản hồi khi ghi DB thất bại.

**Ghi chú:** Đây là kết quả rà soát mã nguồn. GL-08 còn chờ kết quả toàn bộ test backend và hai tệp e2e ngân hàng trên máy dev.

**26/11/2026 · GL-09** — Đã viết hướng dẫn demo, cấu hình Render và đường chuyển tiếp API trên Vercel. Chờ chủ dự án xác nhận có thể làm theo từng bước. Kiểm tra HTTPS, cookie và webhook trên host thật thuộc bước triển khai.

**GL-10 · 26/11/2026** — Đã bổ sung quy tắc cache API tại backend và hướng dẫn kiểm tra qua Vercel ở mục 5 của deploy/README.md. Kiểm tra HIT của bản GL-10 trên domain thật sau khi triển khai. GL-11 tiếp theo.
Kiểm tra backend: 148/148 file, 2925/2925 test pass (2 workers, timeout 20 giây), build pass, lint 0 lỗi và 4 cảnh báo. Trước deploy, hai GET filters qua Vercel đều trả MISS.

**26/11/2026 · GL-11** — Chủ dự án chọn Q-GL-7B. Bổ sung script pg_dump và hướng dẫn đặt lịch Windows, lưu bản riêng và thử khôi phục vào PostgreSQL local mới. Đã kiểm tra cú pháp và ba tình huống mô phỏng (thành công, lỗi dump, lỗi đọc archive). Chưa đặt lịch hay sao lưu dữ liệu thật. Kiểm tra GL-10 sau deploy: public/filters trả MISS rồi HIT; me/viewings trả 401, no-store, MISS.

**26/11/2026 · GL-12 — Tổng kết triển khai demo.** Giao diện Vercel gọi backend Render cùng origin qua rewrite; health trả HTTP 200 và chủ dự án đã đăng nhập thành công. GL-10 đã kiểm tra trên domain Vercel: public/filters trả MISS rồi HIT, me/viewings khi chưa đăng nhập trả 401 và no-store. GL-11 có script pg_dump và hướng dẫn Windows trong commit 2fcd723; ba tình huống mô phỏng đã qua. Lịch backup và bản sao dữ liệu thật chưa được xác nhận; diễn tập restore vào DB riêng ở GL-24. Render Free còn giới hạn ngủ, nên DEP-02 cho production vẫn mở. Tiếp theo GL-13 kiểm kê hạ tầng và các dịch vụ tích hợp.
### Kiểm kê GL-13

Ngày 27/11/2026. Phạm vi hiện tại là bản demo đồ án.

**GL-14 và GL-15 (27/11/2026).** Ảnh Environment của Render có đủ tên biến GL-14, gồm cả ba biến mail. Bản demo đã nhận đăng nhập và trả HTTP 200 cho webhook. Backend gọi `validateEnv()` trước khi mở cổng. Ảnh chỉ hiển thị tên biến. Việc dùng khóa production riêng và lưu bản sao CCCD_KEY ngoài Render còn chờ xác nhận. Bảng dưới tổng kết các dịch vụ đã chạy và các mục còn mở.

| Hạng mục | Đã xác nhận | Còn cần kiểm tra |
|---|---|---|
| Frontend, tên miền và CDN | Rooms dùng HTTPS trên `rooms-sigma-ten.vercel.app`. GL-10 đã ghi nhận CDN trả HIT cho bộ lọc công khai. | Bản demo dùng tên miền Vercel. Tên miền và DNS riêng cho production chưa được xác nhận. |
| Backend | Người dùng đã đăng nhập qua Vercel vào API trên Render. | DEP-02 còn mở vì Render Free có thể ngủ. |
| PostgreSQL | Health, đăng nhập và đối soát hóa đơn đã chạy trên DB demo. | Đối chiếu vùng Singapore trên dashboard của nhà cung cấp và xác nhận DB dành cho production. |
| Email | Backend có cấu hình cho Resend. | Xác nhận domain gửi đã Verified và email thử đến hộp thư. |
| Ảnh | Backend dùng Cloudinary qua `CLOUDINARY_URL`. | Tải một ảnh phòng mẫu trên bản triển khai và mở lại. Tài khoản Cloudinary production chưa được xác nhận. |
| Ngân hàng | Chủ dự án nghiệm thu demo ngày 27/11/2026. SePay Test mode ghi nhận giao dịch #54748 trả 200 ngay lần đầu. Rooms đã đối soát TT11 (5.000 đ). Đã bật HMAC và tự gửi lại. | Bỏ qua diễn tập 503 theo quyết định nghiệm thu demo. Tích hợp Live chưa được kiểm chứng. |

### 27/11/2026 — Desktop public room layout (FE-P2-15, UI-23, ROOM-08)

The listing gives the two checkbox groups a wider grid area and top-aligns adjacent selects. On the detail page the cost panels use the available width and keep the desktop monthly total on one line. Frontend lint and production build passed. Desktop visual acceptance is pending.
The first full frontend test run reported a failure in the contract ID photo expiry test. The listing, detail and contract test files passed on focused reruns (21/21). The full frontend suite then exited 0 with test concurrency limited to four.

### 07/12/2026 — Production data cutover (OPS-CUTOVER, G-05, AUTH-03/08, BLD-03/04)

On 07/12/2026 the owner answered “đúng” to the one-time G-05 exception after reviewing the live inventory. The approval covered permanent deletion from Rooms of the deposit of 2,100,000 đồng on HD000054 and the SePay-matched deposit of 5,000 đồng on HD000056, along with the remaining contract, payment, reconciliation and audit history. The owner chose to proceed without a backup. Supabase committed the account replacements and cleanup in one transaction. It removed 176 buildings, 303 rooms, 448 user records, 51 contracts, 341 viewings, 22 invoices, 10 payments and 3 bank transaction records.

The operator independently queried Supabase after commit. The total across the 22 cleared tables was `0` before the login checks, the four stored credentials matched the four verified Argon2id hashes (`4/4`), and the price and service counts matched. After the website checks the 17 business tables still totaled `0`. Fresh authentication activity is expected in the session and audit tables. [Read-only verification in Supabase](https://supabase.com/dashboard/project/dggtsdmrzbkzznxculid/sql/e566c0af-c6a9-4fea-b216-8db91f0a0413)

Three existing staff IDs were retained to preserve price authorship and a fourth was created for the Cầu Giấy manager. The operator signed in and out with each of the four accounts at the production staff portal. All three managers reached the required first-login password change. The Boss saw four accounts and exactly three building options. The table below records the assignments as seen in both SQL and the Boss directory. The operator also checked the public contact link and opened the cover and one room photo for each building. [Boss account directory](https://www.rooms.id.vn/ql/tai-khoan-nguoi-dung) · [Public building galleries](https://www.rooms.id.vn/khu-vuc)

The retained catalog fingerprint before and after commit was `bfe3d4ca654de6fb77d6568a861f1716`. The comparison covered the building details, all room fields, image references and ordering, price history, services, rate plans and tiers. The counts were 57 rooms, 363 room photos, 63 room prices, 12 services, 18 rate plans and 24 tiers. The bank configuration, public contact settings and scheduled job state also matched inside the transaction.

| Building | Manager login suffix | Public contact suffix | Rooms | Room photos | Room price records |
| --- | --- | --- | ---: | ---: | ---: |
| Đống Đa (DD01) | `8888` | `0002` | 14 | 84 | 14 |
| Cầu Giấy (CG01) | `7777` | `0002` | 22 | 140 | 22 |
| Hoàng Mai (HM01) | `6666` | `0003` | 21 | 139 | 27 |

The cleanup preserved the invoice sequence. If SePay redelivers an old credit after the deletion of its deduplication record, the old invoice ID still has no match. BANK-02..04 stores that transfer as `UNMATCHED` for the Boss to reconcile with the provider before taking any action. An offline check of the production matching function with an absent invoice returned `match = false`. The cutover acted only on the Rooms database.

<details>
<summary>Rà soát độc lập biên bản OPS-CUTOVER</summary>

**KẾT LUẬN: DUYỆT biên bản OPS-CUTOVER.** Hai lỗi chặn và ghi chú BLD-04 của lần rà soát trước đã được xử lý.

1. Biên bản ghi rõ ngoại lệ G-05 được chủ sở hữu phê duyệt một lần, hai khoản cọc thuộc phạm vi xóa và quyết định bỏ qua sao lưu. Biên bản cũng ghi cách đối soát nếu SePay gửi lại giao dịch cũ sau khi mất bản ghi chống trùng. (`docs/go-live/PROGRESS.md:126`, `:140`)
2. Biên bản xác định người thực hiện và thời điểm kiểm tra. Trước khi thử đăng nhập, 22 bảng đã xóa có tổng cộng 0 dòng. Sau khi thử cả bốn tài khoản, 17 bảng nghiệp vụ vẫn có tổng cộng 0 dòng. (`docs/go-live/PROGRESS.md:128`, `:130`)
3. Với BLD-03/04, biên bản ghi việc đối chiếu phân công quản lý qua SQL và danh bạ Boss, kiểm tra liên kết liên hệ công khai và ghi đuôi số quan sát được cho từng tòa DD01, CG01, HM01. (`docs/go-live/PROGRESS.md:130`, `:134–138`)

**Phạm vi chứng cứ:** Reviewer chỉ đọc qua Git các thay đổi chưa commit (2 tệp, +19/−0 dòng) và đối chiếu đặc tả. Kết quả production do người vận hành ghi nhận. Reviewer không mở liên kết, truy cập web hoặc cơ sở dữ liệu, hay chạy kiểm thử.

</details>

### 07/12/2026 — Five months of activity for the thesis presentation (OPS-PRESENTATION, RATE-04, BIL-07/08, RPT-01..06)

The owner requested fictional rental activity from July through November on the existing Rooms deployment. The three buildings, 57 rooms, 363 room images, 63 room price records and four staff accounts passed the before-and-after comparison. The 18 original tariffs started on 1 September. The presentation adds 18 historical plans and 24 tiers effective 1 July at the same unit prices so July and August bills can be calculated. November consumption is invoiced on 1 December under postpaid billing. A few bookings made in November schedule December visits or handovers.

The operator counted 3,371 presentation records across 21 tables in Supabase. They include 47 tenants, 25 guests, 96 viewings, 47 contracts (40 active, 3 held, 3 ended and 1 cancelled), 366 meter readings, 187 invoices and 161 payments. Residents submitted 28 requests and 15 service inquiries. The inbox contains 31 conversations and 89 messages. The 66 reconciliation entries carry `academic_presentation` in their stored source payload. The import performed no external bank or mail operations. Customer email addresses use the reserved `.invalid` suffix.

| Month | Rooms occupied at month end | Revenue (đồng) | Resolved incident costs (đồng) |
| --- | ---: | ---: | ---: |
| July | 12 | 350,000 | 1,465,000 |
| August | 22 | 32,065,805 | 740,000 |
| September | 30 | 89,414,081 | 920,000 |
| October | 35 | 126,096,044 | 1,180,000 |
| November | 40 | 144,543,243 | 320,000 |

July revenue came from the agreed portion of a cancelled reservation deposit. July rent first generated cash receipts in August. Month-end occupancy reached 16/22 at Cầu Giấy, 10/14 at Đống Đa and 14/21 at Hoàng Mai. On 7 December four overdue monthly invoices totaled 18,079,000 đồng. One September invoice for 4,590,000 đồng was due on 31 October. Three October invoices totaling 13,489,000 đồng were due on 30 November. November consumption is due on 31 December. [Read-only Supabase report](https://supabase.com/dashboard/project/dggtsdmrzbkzznxculid/sql/42fae96d-5e2a-4660-9143-6f8bbc4d49e2)

The operator independently recalculated rent and metered charges for all 137 issued monthly invoices and checked the quantities and prorated prices on all 363 service and parking lines. All 187 invoice totals matched their lines and all payments matched their invoices. No occupied lease periods overlapped. The live Boss chart displayed the same five revenue figures and 40/57 current occupancy. In the tenant portal, Nguyễn Khánh Linh saw overdue invoice TT395 alongside paid bills. In the guest portal, Nguyễn Bảo Trâm saw her completed visit at Cầu Giấy and her confirmed visit at Đống Đa on 10 December at 19:00. All verification logins were signed out.

For a later owner-authorized removal, `public.settings` contains the separate key `presentation_202607_202611`. Its `value.ids` lists the actual primary keys by table, including pairs for `contract_services`. `value.rowCounts` records the counts at import. Before removal, inspect subsequent sessions, notices, audit events and any later operational records referring to these IDs. The existing four staff are outside the list of new user IDs. The July tariff copies are included and the original September rates remain outside the batch.

<details>
<summary>Rà soát độc lập biên bản OPS-PRESENTATION</summary>

**KẾT LUẬN: DUYỆT** biên bản OPS-PRESENTATION.

**Phạm vi:** Diff chưa commit so với `HEAD`, 2 tệp, +21/−0 dòng. `git diff --check HEAD` không báo lỗi khoảng trắng.

#### Lỗi chặn

Không phát hiện.

#### Nên sửa

`docs/go-live/PROGRESS.md:169` — Nên ghi rõ kỳ tiêu thụ hoặc ngày đến hạn của bốn hóa đơn quá hạn tổng cộng 18.079.000 đồng. Theo BIL-08, hóa đơn tiêu thụ tháng 11 phát hành ngày 01/12 đến hạn ngày 31/12. Chi tiết này giúp người thuyết trình giải thích đúng số nợ tại ngày 07/12.

#### Ghi chú

- **Số liệu.** Bốn trạng thái hợp đồng cộng đủ 47. Số phòng đang thuê theo tòa cộng thành 40/57, khớp số cuối tháng 11 và số người vận hành ghi nhận trên màn hình Boss. Khoản thu 350.000 đồng tháng 7 từ phần cọc giữ lại khi hủy phù hợp CON-12 và RPT-01. (`docs/go-live/PROGRESS.md:159`, `:163`, `:169`, `:171`)
- **Deployment.** Biên bản ghi nhận ba điểm trình diễn cụ thể trên hệ thống đang triển khai gồm biểu đồ doanh thu năm tháng của Boss, hóa đơn quá hạn TT395 của người thuê và lịch xem phòng đã xác nhận lúc 19:00 ngày 10/12 của khách. Đây là quan sát của người vận hành. (`docs/go-live/PROGRESS.md:171`)
- **Dọn riêng.** Khóa `presentation_202607_202611` xác định lô theo ID từng bảng và lưu số dòng đối chiếu. Khóa ghép `(contract_id, service_id)` khớp schema. Danh sách loại trừ bốn tài khoản nhân sự và biểu giá gốc tháng 9. Khi chủ dự án duyệt dọn, cần đối chiếu `value.ids` với `value.rowCounts` và kiểm tra các bản ghi phát sinh sau nhập có tham chiếu đến lô. (`docs/go-live/PROGRESS.md:173`, `Source/backend/prisma/schema.prisma:569`)

#### Đã kiểm

Đã đọc diff `docs/LESSONS.md`, `docs/go-live/PROGRESS.md` và đối chiếu G-02/G-05, VIEW-06, RATE-04, CON-12, BIL-07/08, RPT-01..06 cùng khóa chính `contract_services`. Reviewer chỉ dùng Git đọc, không sửa tệp, truy cập DB/web hoặc chạy test. Tổng 3.371 bản ghi, nội dung thực tế của danh sách ID và kết quả trên deployment là số liệu do người vận hành ghi nhận.

Đã bổ sung số hóa đơn, số tiền và hạn thu theo hai kỳ sau khi đối chiếu lại trên Supabase.

</details>

### 07/12/2026 — Presentation contract images (OPS-PRESENTATION, CON-16/22)

The production import manifest `presentation_202607_202611` identified 43 signed contracts whose tenants moved in, including 40 active and 3 ended contracts. All 43 had an empty scan field. The remaining three holds and one cancellation had no move-in date. The export matched both contract and tenant IDs against the manifest.

Each of the 43 PNGs contains four numbered pages of the official Vietnamese Rooms print form. The printed clauses, room, signer, dates, rent and deposit were checked against the filled template. Each page carries "BẢN MINH HỌA · DỮ LIỆU GIẢ LẬP", with the signature spaces left blank. The archive contains 43 distinct, verified PNGs (172 pages).

The local importer verified all 43 source images. Its first attempt to connect to the database stopped at Prisma `P1001`. The images were subsequently uploaded through the production Cloudinary media library. All 43 have distinct immutable asset IDs. Each asset summary matched its contract folder, checksum-bearing public ID, PNG format, 1323 × 7517 dimensions and `Authenticated` delivery type.

The first production transaction attached HD000238 and wrote one audit entry. The batch transaction checked all 43 contracts, attached the other 42, and wrote 42 audit entries. A separate read matched all 43 stored asset IDs and their audit checksums (40 active, 3 ended, zero mismatches). A second read confirmed that all three holds and the one cancellation had no scan. The full-size private PNG served by Cloudinary for HD000282 matched the source byte for byte (648,737 bytes, SHA-256 `3fa0c8f3393013f7355e4dbe0e00dcdfe928d17e9600b2a0cdf0ce3f2490b5c6`). The Rooms staff detail route for HD000238 redirected the verification session to manager sign-in.
