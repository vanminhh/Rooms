import { InternalServerErrorException } from '@nestjs/common';
import { renderContractPrint, type ContractPrintValues } from './contract-print.js';

const DRAFT_LABEL = 'BẢN NHÁP – chưa dùng để ký'; // CON-22 / Q-15.
const values: ContractPrintValues = {
  'contract.code': 'HD000042', 'contract.startDate': '31/01/2027', 'contract.endDate': '29/04/2027',
  'contract.termMonths': '3', 'contract.rent': '2.500.000 đ', 'contract.deposit': '2.500.000 đ',
  'contract.terms': 'Giữ yên tĩnh sau 22 giờ',
  'building.name': 'Tòa Cầu Giấy', 'building.code': 'CG01', 'building.address': '12 Phố A',
  'building.ward': 'Dịch Vọng', 'building.district': 'Cầu Giấy', 'room.code': 'P301',
  'tenant.fullName': 'Nguyễn Văn An', 'tenant.phone': '0900000004', 'tenant.dateOfBirth': '02/01/1995',
  'tenant.idNumberLast4': '6789',
  'contract.signedDate': '20/01/2027', 'contract.rentInWords': 'Hai triệu năm trăm nghìn đồng',
  'contract.depositInWords': 'Hai triệu năm trăm nghìn đồng', 'room.areaM2': '25,5', 'landlord.fullName': 'Phạm Minh Đức',
};

function expectInvalid(setting: unknown) {
  try {
    renderContractPrint(setting, values);
    expect.unreachable('Invalid template must fail');
  } catch (error) {
    expect(error).toBeInstanceOf(InternalServerErrorException);
    const exception = error as InternalServerErrorException;
    expect(exception.getStatus()).toBe(500);
    expect(exception.getResponse()).toMatchObject({ message: 'INTERNAL_ERROR' });
  }
}

describe('CON-22 / D-36 / Q-15: plain-text contract template rendering', () => {
  it.each([undefined, null])('Q-15: missing setting %j uses the official contract form and fills safe contract values', setting => {
    const result = renderContractPrint(setting, values);
    expect(result.isDraft).toBe(false);
    expect(result.content).not.toContain(DRAFT_LABEL);
    for (const text of ['= HỢP ĐỒNG THUÊ NHÀ', 'Luật Nhà ở số 27/2023/QH15', '* Điều 10.', 'HD000042', 'Ông/Bà: Phạm Minh Đức',
      'Ông/Bà: Nguyễn Văn An', 'phòng P301', '25,5 m2', '2.500.000 đ/tháng (bằng chữ: Hai triệu năm trăm nghìn đồng mỗi tháng)',
      'ngày 31/01/2027 đến ngày 29/04/2027', 'Hà Nội, ngày 20/01/2027', 'Giữ yên tĩnh sau 22 giờ', '| Phạm Minh Đức|Nguyễn Văn An']) {
      expect(result.content).toContain(text);
    }
    expect(result.content).not.toContain('6789'); // CON-22: the real form leaves the CCCD lines for handwriting.
    expect(result.content).not.toContain('{{');
  });

  it('Q-15: a legacy text setting is always marked draft', () => {
    expect(renderContractPrint('Hợp đồng {{contract.code}}: {{tenant.fullName}}', values)).toEqual({
      content: `${DRAFT_LABEL}\n\nHợp đồng HD000042: Nguyễn Văn An`, isDraft: true,
    });
  });

  it('CON-22: an explicitly approved object produces the filled text without a draft marker', () => {
    expect(renderContractPrint({ content: '{{contract.code}} / {{room.code}} / {{contract.rent}}', isDraft: false }, values))
      .toEqual({ content: 'HD000042 / P301 / 2.500.000 đ', isDraft: false });
  });

  it('Q-15: an explicit draft object retains the draft label exactly once', () => {
    const result = renderContractPrint({ content: `${DRAFT_LABEL}\n{{contract.code}}`, isDraft: true }, values);
    expect(result).toEqual({ content: `${DRAFT_LABEL}\nHD000042`, isDraft: true });
    expect(result.content.split(DRAFT_LABEL)).toHaveLength(2);
  });

  it('CON-22: whitespace around a known placeholder is accepted', () => {
    expect(renderContractPrint({ content: '{{ tenant.fullName }} — {{ contract.endDate }}', isDraft: false }, values))
      .toEqual({ content: 'Nguyễn Văn An — 29/04/2027', isDraft: false });
  });

  it('CON-22/D-66: missing district renders the default and saved address without an extra comma', () => {
    const withoutDistrict = { ...values, 'building.ward': 'Phường Cầu Giấy', 'building.district': '' };
    const standard = renderContractPrint(null, withoutDistrict);
    expect(standard.content).toContain('12 Phố A, Phường Cầu Giấy, Hà Nội');
    expect(standard.content).not.toContain('Phường Cầu Giấy, , Hà Nội');
    const saved = renderContractPrint({ content: 'Địa chỉ: {{building.address}}, {{ building.ward }}, {{ building.district }}, Hà Nội.\n{{tenant.fullName}}', isDraft: false }, withoutDistrict);
    expect(saved.content).toBe('Địa chỉ: 12 Phố A, Phường Cầu Giấy, Hà Nội.\nNguyễn Văn An');
    expect(renderContractPrint({ content: 'Địa chỉ: {{building.ward}}, {{building.district}}, Hà Nội', isDraft: false }, values).content)
      .toBe('Địa chỉ: Dịch Vọng, Cầu Giấy, Hà Nội');
    const unrelated = 'Điều A,\n\n{{building.district}}Điều B';
    expect(renderContractPrint({ content: unrelated, isDraft: false }, withoutDistrict).content).toBe('Điều A,\n\nĐiều B');
  });

  it('CON-22: inserted values stay literal through one substitution pass, including dollar replacement patterns', () => {
    const literal = "{{room.code}} $& $` $' $$";
    const input = { ...values, 'tenant.fullName': literal, 'contract.terms': '{{tenant.passwordHash}}' };
    expect(renderContractPrint({ content: '{{tenant.fullName}} | {{room.code}} | {{contract.terms}}', isDraft: false }, input))
      .toEqual({ content: `${literal} | P301 | {{tenant.passwordHash}}`, isDraft: false });
  });

  it('CON-22: script-like plain text remains data rather than executable template code', () => {
    const content = '<script>globalThis.secret = "changed";</script> {{contract.code}}';
    expect(renderContractPrint({ content, isDraft: false }, values))
      .toEqual({ content: '<script>globalThis.secret = "changed";</script> HD000042', isDraft: false });
  });

  it.each([
    '{{tenant.passwordHash}}', '{{tenant.idNumberEnc}}', '{{tenant.idNumber}}',
    '{{__proto__}}', '{{constructor}}', '{{tenant.constructor}}', '{{process.env}}',
    "{{constructor.constructor('return process')()}}",
  ])('CON-22: unknown or prototype/expression placeholder %s is rejected with a constant error', template => {
    expectInvalid({ content: template, isDraft: false });
  });

  it.each([
    '{{contract.code', 'contract.code}}', '{{{{contract.code}}}}', '{{}}', '{{ }}', '{{tenant.{{room.code}}}}',
    '{{{contract.code}}}', '{{{contract.code}}', '{{contract.code}}}',
  ])('CON-22: malformed braces %s are rejected', template => {
    expectInvalid({ content: template, isDraft: false });
  });

  it.each([
    '', ' \n\t ', 'NUL\0template', false, 0, [], ['{{contract.code}}'],
    {}, { content: '{{contract.code}}' }, { isDraft: false },
    { content: 3, isDraft: false }, { content: '{{contract.code}}', isDraft: 'false' },
    { content: null, isDraft: true },
  ])('CON-22: malformed setting %j is rejected rather than silently approved', setting => {
    expectInvalid(setting);
  });
});
