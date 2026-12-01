// Error codes of 01-architecture#error-codes, plus INVALID_CREDENTIALS (AUTH-01),
// ACCOUNT_LOCKED (AUTH-02) and INTERNAL_ERROR (API-04, 500).
export enum ErrorCode {
  SERVICE_ROOM_PHONE_MISMATCH = 'SERVICE_ROOM_PHONE_MISMATCH',
  VALIDATION_FAILED = 'VALIDATION_FAILED',
  UNAUTHENTICATED = 'UNAUTHENTICATED',
  PASSWORD_CHANGE_REQUIRED = 'PASSWORD_CHANGE_REQUIRED',
  FORBIDDEN = 'FORBIDDEN',
  OUT_OF_SCOPE = 'OUT_OF_SCOPE',
  NOT_FOUND = 'NOT_FOUND',
  CONFLICT_STATE = 'CONFLICT_STATE',
  TOO_MANY_REQUESTS = 'TOO_MANY_REQUESTS',
  PHONE_TAKEN = 'PHONE_TAKEN',
  EMAIL_TAKEN = 'EMAIL_TAKEN',
  EMAIL_NOT_VERIFIED = 'EMAIL_NOT_VERIFIED',
  WRONG_PORTAL = 'WRONG_PORTAL',
  OTP_INVALID = 'OTP_INVALID',
  MAIL_UNAVAILABLE = 'MAIL_UNAVAILABLE',
  MANAGER_MAX_2_BUILDINGS = 'MANAGER_MAX_2_BUILDINGS',
  ROOM_NOT_AVAILABLE = 'ROOM_NOT_AVAILABLE',
  VIEWING_TIME_TAKEN = 'VIEWING_TIME_TAKEN',
  VIEWING_OVERLAP_WARNING = 'VIEWING_OVERLAP_WARNING',
  CONTRACT_TERM_TOO_SHORT = 'CONTRACT_TERM_TOO_SHORT',
  DEPOSIT_NOT_PAID = 'DEPOSIT_NOT_PAID',
  INVOICE_NOT_UNPAID = 'INVOICE_NOT_UNPAID',
  PAYMENT_AMOUNT_MISMATCH = 'PAYMENT_AMOUNT_MISMATCH',
  METER_VALUE_DECREASED = 'METER_VALUE_DECREASED',
  PRICE_NOT_APPROVED = 'PRICE_NOT_APPROVED',
  PRICE_PROPOSAL_EXPIRED = 'PRICE_PROPOSAL_EXPIRED',
  RATE_PLAN_MISSING = 'RATE_PLAN_MISSING',
  PENDING_REQUEST_EXISTS = 'PENDING_REQUEST_EXISTS',
  WEBHOOK_SIGNATURE_INVALID = 'WEBHOOK_SIGNATURE_INVALID',
  INVALID_CREDENTIALS = 'INVALID_CREDENTIALS',
  ACCOUNT_LOCKED = 'ACCOUNT_LOCKED',
  UPLOAD_NOT_CONFIGURED = 'UPLOAD_NOT_CONFIGURED',
  WEBHOOK_NOT_CONFIGURED = 'WEBHOOK_NOT_CONFIGURED', // Q-P4-35
  CHAT_UNAVAILABLE = 'CHAT_UNAVAILABLE', // CHAT-06
  GOOGLE_UNAVAILABLE = 'GOOGLE_UNAVAILABLE', // AUTH-19
  GOOGLE_TOKEN_INVALID = 'GOOGLE_TOKEN_INVALID', // AUTH-18, AUTH-19
  GOOGLE_NOT_ALLOWED = 'GOOGLE_NOT_ALLOWED', // AUTH-17
  GOOGLE_ALREADY_LINKED = 'GOOGLE_ALREADY_LINKED', // AUTH-18, AUTH-20
  INTERNAL_ERROR = 'INTERNAL_ERROR',
}

// [ASSUMPTION] wording outside AUTH-01/AUTH-02 is proposed; the owner may edit it.
export const ERRORS: Record<ErrorCode, { status: number; message: string }> = {
  [ErrorCode.SERVICE_ROOM_PHONE_MISMATCH]: { status: 400, message: 'Số điện thoại không khớp với phòng' },
  [ErrorCode.VALIDATION_FAILED]: { status: 400, message: 'Dữ liệu không hợp lệ' },
  [ErrorCode.UNAUTHENTICATED]: { status: 401, message: 'Bạn cần đăng nhập để tiếp tục' },
  [ErrorCode.PASSWORD_CHANGE_REQUIRED]: {
    status: 403,
    message: 'Bạn cần đổi mật khẩu trước khi tiếp tục',
  },
  [ErrorCode.FORBIDDEN]: { status: 403, message: 'Bạn không có quyền thực hiện thao tác này' },
  [ErrorCode.OUT_OF_SCOPE]: { status: 403, message: 'Dữ liệu này nằm ngoài phạm vi của bạn' },
  [ErrorCode.NOT_FOUND]: { status: 404, message: 'Không tìm thấy dữ liệu' },
  [ErrorCode.CONFLICT_STATE]: {
    status: 409,
    message: 'Thao tác không hợp lệ ở trạng thái hiện tại',
  },
  [ErrorCode.TOO_MANY_REQUESTS]: {
    status: 429,
    message: 'Bạn thao tác quá nhiều lần, vui lòng thử lại sau',
  },
  [ErrorCode.PHONE_TAKEN]: { status: 409, message: 'Số điện thoại đã được sử dụng' },
  [ErrorCode.EMAIL_TAKEN]: { status: 409, message: 'Email đã được dùng cho tài khoản khác' },
  [ErrorCode.EMAIL_NOT_VERIFIED]: { status: 403, message: 'Email chưa được xác minh' },
  // AUTH-16, D-43: right password, but the account does not belong to the entry used to log in.
  [ErrorCode.WRONG_PORTAL]: { status: 403, message: 'Tài khoản này không đăng nhập được ở lối vào này. Hãy chọn đúng lối vào.' },
  [ErrorCode.OTP_INVALID]: { status: 400, message: 'Mã xác minh không đúng hoặc đã hết hạn' },
  [ErrorCode.MAIL_UNAVAILABLE]: { status: 503, message: 'Chưa gửi được email, vui lòng thử lại sau' },
  [ErrorCode.MANAGER_MAX_2_BUILDINGS]: {
    status: 409,
    message: 'Mỗi quản lý chỉ phụ trách tối đa 2 tòa',
  },
  [ErrorCode.ROOM_NOT_AVAILABLE]: { status: 409, message: 'Phòng không còn trống' },
  [ErrorCode.VIEWING_TIME_TAKEN]: { status: 409, message: 'Giờ này đã hết chỗ hoặc trùng lịch ở tòa khác, vui lòng chọn giờ khác' },
  [ErrorCode.VIEWING_OVERLAP_WARNING]: { status: 409, message: 'Khách đã có lịch xem ở tòa khác vào cùng giờ' },
  [ErrorCode.CONTRACT_TERM_TOO_SHORT]: {
    status: 400,
    message: 'Thời hạn hợp đồng tối thiểu 3 tháng',
  },
  [ErrorCode.DEPOSIT_NOT_PAID]: { status: 409, message: 'Hóa đơn cọc chưa được thanh toán' },
  [ErrorCode.INVOICE_NOT_UNPAID]: {
    status: 409,
    message: 'Hóa đơn không ở trạng thái chờ thanh toán',
  },
  [ErrorCode.PAYMENT_AMOUNT_MISMATCH]: {
    status: 409,
    message: 'Số tiền thanh toán không khớp tổng hóa đơn',
  },
  [ErrorCode.METER_VALUE_DECREASED]: {
    status: 400,
    message: 'Chỉ số mới nhỏ hơn chỉ số trước',
  },
  [ErrorCode.PRICE_NOT_APPROVED]: { status: 409, message: 'Phòng chưa có giá được duyệt' },
  [ErrorCode.PRICE_PROPOSAL_EXPIRED]: {
    status: 409,
    message: 'Đề xuất đã quá ngày hiệu lực, vui lòng đề xuất lại',
  },
  [ErrorCode.RATE_PLAN_MISSING]: {
    status: 409,
    message: 'Chưa có đơn giá được duyệt cho kỳ này',
  },
  [ErrorCode.PENDING_REQUEST_EXISTS]: {
    status: 409,
    message: 'Đã có yêu cầu đang chờ xử lý',
  },
  [ErrorCode.WEBHOOK_SIGNATURE_INVALID]: {
    status: 401,
    message: 'Chữ ký webhook không hợp lệ',
  },
  [ErrorCode.INVALID_CREDENTIALS]: {
    status: 401,
    message: 'Số điện thoại hoặc mật khẩu không đúng',
  },
  [ErrorCode.ACCOUNT_LOCKED]: { status: 403, message: 'Tài khoản đã bị khóa. Liên hệ quản lý.' },
  [ErrorCode.UPLOAD_NOT_CONFIGURED]: { status: 503, message: 'Chưa cấu hình tải ảnh' },
  [ErrorCode.WEBHOOK_NOT_CONFIGURED]: { status: 503, message: 'Chưa cấu hình nhận tiền qua ngân hàng' },
  [ErrorCode.CHAT_UNAVAILABLE]: { status: 503, message: 'Trợ lý đang bận, vui lòng thử lại sau' },
  // D-50, AUTH-17..AUTH-20 (wording proposed in docs/change-google-login/PLAN.md §2.4).
  [ErrorCode.GOOGLE_UNAVAILABLE]: { status: 503, message: 'Chưa đăng nhập được bằng Google, vui lòng thử lại sau' },
  [ErrorCode.GOOGLE_TOKEN_INVALID]: { status: 401, message: 'Không xác minh được tài khoản Google. Vui lòng thử lại.' },
  [ErrorCode.GOOGLE_NOT_ALLOWED]: {
    status: 403,
    message: 'Tài khoản quản lý không dùng đăng nhập Google. Hãy đăng nhập bằng số điện thoại và mật khẩu.',
  },
  [ErrorCode.GOOGLE_ALREADY_LINKED]: { status: 409, message: 'Tài khoản Google này đã được liên kết với tài khoản khác' },
  [ErrorCode.INTERNAL_ERROR]: {
    status: 500,
    message: 'Có lỗi xảy ra, vui lòng thử lại sau',
  },
};
