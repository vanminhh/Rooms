// G-04, AUTH-22 (D-51): phones starting 00 are kept for deleted accounts, so no new account may take one.
export const ACCOUNT_PHONE_RE = /^0[1-9][0-9]{8}$/;

// shortcut: ids above 99 999 999 would not fit the 10-digit phone; widen the column or the scheme before that.
export const anonymisedPhone = (userId: number): string => '00' + String(userId).padStart(8, '0');

// Stored data shown to staff (Vietnamese only, LOC-01), not messages, so they stay out of the auth sources.
export const DELETED_ACCOUNT_NAME = 'Tài khoản đã xóa';
export const DELETED_ACCOUNT_VIEWING_NOTE = 'Khách đã xóa tài khoản';
