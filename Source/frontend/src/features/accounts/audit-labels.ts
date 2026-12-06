// AUD-02 codes used by both the account history and the system audit log.
export const accountAuditLabels: Record<string, string> = {
  'user.update': 'Sửa thông tin', 'user.lock': 'Khóa tài khoản', 'user.unlock': 'Mở khóa tài khoản',
  'user.delete_by_boss': 'Boss xóa tài khoản', 'user.delete_self': 'Khách tự xóa tài khoản',
  'user.reset_password_by_staff': 'Nhân viên đặt lại mật khẩu', 'user.reset_password': 'Đặt lại mật khẩu qua email',
  'user.change_password': 'Đổi mật khẩu', 'user.link_google': 'Liên kết Google', 'user.unlink_google': 'Bỏ liên kết Google',
  'user.role_change': 'Khách thành người thuê', 'manager.create': 'Tạo tài khoản quản lý', 'manager.deactivate': 'Khóa tài khoản quản lý',
}
