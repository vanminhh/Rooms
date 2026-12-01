// CON-22 / Q-15: the owner's real contract form (01/12/2026). No imports: prisma/seed.ts loads this file directly.
// Line markers rendered by the FE print page: "= " centered bold, "~ " centered, "* " bold, "| a|b" two columns.
export const DEFAULT_CONTRACT_TEMPLATE = `= CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM
= Độc lập - Tự do - Hạnh phúc
~ ---o0o---

~ Hà Nội, ngày {{contract.signedDate}}

= HỢP ĐỒNG THUÊ NHÀ
~ Số: {{contract.code}}

- Căn cứ Bộ luật Dân sự số 91/2015/QH13 ngày 24/11/2015;
- Căn cứ Luật Nhà ở số 27/2023/QH15 ngày 27/11/2023;
- Căn cứ vào nhu cầu và sự thỏa thuận của các bên tham gia Hợp đồng;

Hôm nay, ngày {{contract.signedDate}}, các Bên gồm:

* BÊN CHO THUÊ (BÊN A)
Ông/Bà: {{landlord.fullName}}
CMND/CCCD số: ...................... Ngày cấp: .................. Nơi cấp: ..............................
Nơi ĐKTT: ..............................................................................................

* BÊN THUÊ (BÊN B)
Ông/Bà: {{tenant.fullName}}
CMND/CCCD số: ...................... Ngày cấp: .................. Nơi cấp: ..............................
Nơi ĐKTT: ..............................................................................................

Bên A và Bên B sau đây gọi chung là "Hai Bên" hoặc "Các Bên".
Sau khi thảo luận, Hai Bên thống nhất đi đến ký kết Hợp đồng thuê nhà ("Hợp Đồng") với các điều khoản và điều kiện dưới đây:

* Điều 1. Phòng cho thuê và tài sản kèm theo
1.1. Bên A đồng ý cho Bên B thuê và Bên B đồng ý thuê phòng {{room.code}} thuộc tòa nhà {{building.name}} ({{building.code}}), địa chỉ: {{building.address}}, {{building.ward}}, {{building.district}}, Hà Nội, để sử dụng làm nơi để ở.
1.2. Diện tích phòng thuê: {{room.areaM2}} m2.
1.3. Phòng được bàn giao kèm các trang thiết bị ghi trong Biên bản bàn giao tài sản lập khi Bên B nhận phòng. Biên bản bàn giao là một phần không tách rời của Hợp Đồng.
1.4. Bên A cam kết phòng cho thuê nêu trên là tài sản Bên A có quyền cho thuê hợp pháp. Mọi tranh chấp phát sinh từ tài sản cho thuê, Bên A hoàn toàn chịu trách nhiệm trước pháp luật.

* Điều 2. Bàn giao và sử dụng phòng thuê
2.1. Thời điểm Bên A bàn giao phòng thuê cho Bên B: ngày {{contract.startDate}}.
2.2. Bên B được toàn quyền sử dụng phòng thuê kể từ thời điểm bàn giao nêu tại Mục 2.1 trên đây.

* Điều 3. Thời hạn thuê
3.1. Thời hạn thuê là {{contract.termMonths}} tháng, từ ngày {{contract.startDate}} đến ngày {{contract.endDate}}.
3.2. Hết thời hạn thuê nêu trên, nếu Bên B có nhu cầu tiếp tục thuê thì Bên A ưu tiên cho Bên B tiếp tục thuê.

* Điều 4. Đặt cọc
4.1. Bên B giao cho Bên A một khoản tiền là {{contract.deposit}} (bằng chữ: {{contract.depositInWords}}) ngay sau khi ký Hợp Đồng này. Số tiền này là tiền đặt cọc để bảo đảm thực hiện Hợp Đồng.
4.2. Nếu Bên B đơn phương chấm dứt Hợp Đồng mà không thực hiện nghĩa vụ báo trước tới Bên A thì Bên A không phải hoàn trả lại Bên B số tiền đặt cọc này. Nếu Bên A đơn phương chấm dứt Hợp Đồng mà không thực hiện nghĩa vụ báo trước tới Bên B thì Bên A phải hoàn trả lại Bên B số tiền đặt cọc và bồi thường thêm một khoản bằng chính tiền đặt cọc.
4.3. Tiền đặt cọc không được dùng để thanh toán tiền thuê. Nếu Bên B vi phạm Hợp Đồng làm phát sinh thiệt hại cho Bên A thì Bên A có quyền khấu trừ tiền đặt cọc để bù đắp chi phí khắc phục thiệt hại. Mức chi phí bù đắp thiệt hại được Các Bên thống nhất bằng văn bản.
4.4. Khi kết thúc thời hạn thuê hoặc kể từ ngày chấm dứt Hợp Đồng, Bên A hoàn lại cho Bên B số tiền đặt cọc sau khi đã khấu trừ các khoản tiền còn phải thanh toán và chi phí khắc phục thiệt hại (nếu có).

* Điều 5. Tiền thuê phòng
5.1. Tiền thuê phòng nêu tại Mục 1.1 Điều 1 là {{contract.rent}}/tháng (bằng chữ: {{contract.rentInWords}} mỗi tháng).
5.2. Tiền thuê phòng không bao gồm tiền điện, tiền nước và các khoản phí dịch vụ khác. Các khoản này do Bên B trả theo khối lượng, công suất sử dụng thực tế hàng tháng, tính theo bảng giá điện, nước, dịch vụ niêm yết của tòa nhà {{building.name}} tại thời điểm tính tiền.

* Điều 6. Kỳ thanh toán và phương thức thanh toán
6.1. Tiền thuê và các khoản chi phí sử dụng được thanh toán sau khi ở, theo từng tháng dương lịch, tính từ ngày 01 đến ngày cuối cùng của tháng.
6.2. Tháng đầu tiên và tháng cuối cùng của thời hạn thuê, nếu không trọn tháng, được tính theo số ngày Bên B thực tế thuê trong tháng đó.
6.3. Đầu mỗi tháng, Bên A gửi hóa đơn của tháng liền trước cho Bên B trên ứng dụng và qua email. Bên B thanh toán chậm nhất vào ngày cuối cùng của tháng nhận hóa đơn; sau ngày này mà chưa thanh toán thì hóa đơn bị tính là quá hạn.
6.4. Bên B thanh toán bằng đồng Việt Nam theo một trong hai hình thức: chuyển khoản theo mã VietQR ghi trên hóa đơn, hoặc nộp tiền mặt cho quản lý tòa nhà và được ghi nhận trên hệ thống.

* Điều 7. Quyền và nghĩa vụ của Bên cho thuê
7.1. Quyền của Bên A
- Yêu cầu Bên B thanh toán tiền thuê và các chi phí khác đầy đủ, đúng hạn theo thỏa thuận trong Hợp Đồng;
- Yêu cầu Bên B sửa chữa phần hư hỏng, thiệt hại do lỗi của Bên B gây ra.
7.2. Nghĩa vụ của Bên A
- Bàn giao phòng thuê cho Bên B đúng thời gian quy định trong Hợp Đồng;
- Đảm bảo việc cho thuê theo Hợp Đồng này là đúng quy định của pháp luật;
- Đảm bảo cho Bên B sử dụng phòng thuê một cách độc lập và liên tục trong suốt thời hạn thuê, trừ trường hợp Bên B vi phạm pháp luật và/hoặc các quy định của Hợp Đồng này;
- Không xâm phạm trái phép đến tài sản của Bên B trong phòng thuê. Nếu Bên A có hành vi vi phạm gây thiệt hại cho Bên B trong thời gian thuê thì Bên A phải bồi thường;
- Tuân thủ các nghĩa vụ khác theo thỏa thuận tại Hợp Đồng này và/hoặc các văn bản kèm theo Hợp Đồng này, và/hoặc theo quy định của pháp luật Việt Nam.

* Điều 8. Quyền và nghĩa vụ của Bên thuê
8.1. Quyền của Bên B
- Nhận bàn giao phòng thuê đúng thỏa thuận trong Hợp Đồng;
- Được sử dụng phòng thuê làm nơi ở và các hoạt động hợp pháp khác;
- Yêu cầu Bên A sửa chữa kịp thời những hư hỏng không phải do lỗi của Bên B trong phòng thuê để bảo đảm an toàn;
- Được tháo dỡ và đem ra khỏi phòng thuê các tài sản, trang thiết bị của Bên B đã lắp đặt khi hết thời hạn thuê hoặc khi chấm dứt Hợp Đồng.
8.2. Nghĩa vụ của Bên B
- Sử dụng phòng thuê đúng mục đích đã thỏa thuận, giữ gìn phòng thuê và chịu trách nhiệm sửa chữa những hư hỏng do mình gây ra;
- Thanh toán tiền đặt cọc, tiền thuê và các chi phí sử dụng đầy đủ, đúng thời hạn đã thỏa thuận;
- Trả lại phòng thuê cho Bên A khi hết thời hạn thuê hoặc khi chấm dứt Hợp Đồng;
- Mọi việc sửa chữa, cải tạo, lắp đặt bổ sung trang thiết bị làm ảnh hưởng đến kết cấu của phòng thuê, Bên B phải thông báo bằng văn bản cho Bên A và chỉ được tiến hành sau khi có sự đồng ý bằng văn bản của Bên A;
- Tuân thủ chặt chẽ quy định tại Hợp Đồng này, nội quy tòa nhà và các quy định của pháp luật Việt Nam.

* Điều 9. Đơn phương chấm dứt Hợp Đồng
Trường hợp một trong Hai Bên muốn đơn phương chấm dứt Hợp Đồng trước hạn thì phải thông báo bằng văn bản cho Bên kia trước 30 (ba mươi) ngày so với ngày mong muốn chấm dứt. Nếu một trong Hai Bên không thực hiện nghĩa vụ thông báo cho Bên kia thì phải bồi thường cho Bên đó một khoản tiền thuê tương đương với thời gian không thông báo và các thiệt hại khác phát sinh do việc chấm dứt Hợp Đồng trái quy định.

* Điều 10. Điều khoản thi hành
- Hợp Đồng này có hiệu lực kể từ ngày Hai Bên cùng ký kết;
- Các Bên cam kết thực hiện nghiêm chỉnh và đầy đủ các thỏa thuận trong Hợp Đồng này trên tinh thần hợp tác, thiện chí;
- Mọi sửa đổi, bổ sung đối với bất kỳ điều khoản nào của Hợp Đồng phải được lập thành văn bản, có đầy đủ chữ ký của mỗi Bên. Văn bản sửa đổi, bổ sung có giá trị pháp lý như Hợp Đồng và là một phần không tách rời của Hợp Đồng này;
- Hợp Đồng được lập thành 02 (hai) bản có giá trị như nhau, mỗi Bên giữ 01 (một) bản để thực hiện.

* THỎA THUẬN BỔ SUNG (nếu có)
{{contract.terms}}

| BÊN CHO THUÊ (BÊN A)|BÊN THUÊ (BÊN B)
| (ký và ghi rõ họ tên)|(ký và ghi rõ họ tên)



| {{landlord.fullName}}|{{tenant.fullName}}
`;
