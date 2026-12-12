import { InternalServerErrorException } from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-code.js';
import { DEFAULT_CONTRACT_TEMPLATE } from './contract-template.js';

export { DEFAULT_CONTRACT_TEMPLATE };
export const CONTRACT_DRAFT_LABEL = 'BẢN NHÁP – chưa dùng để ký';

export const CONTRACT_PRINT_KEYS = [
  'contract.code', 'contract.startDate', 'contract.endDate', 'contract.termMonths',
  'contract.rent', 'contract.deposit', 'contract.terms',
  'contract.signedDate', 'contract.rentInWords', 'contract.depositInWords',
  'building.name', 'building.code', 'building.address', 'building.ward', 'building.district',
  'room.code', 'room.areaM2', 'landlord.fullName', 'tenant.fullName', 'tenant.phone', 'tenant.dateOfBirth', 'tenant.idNumberLast4',
] as const;
export type ContractPrintValues = Record<(typeof CONTRACT_PRINT_KEYS)[number], string>;
const invalidTemplate = () => new InternalServerErrorException(ErrorCode.INTERNAL_ERROR);

// CON-22: plain text, one substitution pass; no evaluation or recursive expansion.
export function renderContractPrint(setting: unknown, values: ContractPrintValues) {
  let template: string;
  let isDraft: boolean;
  if (setting === undefined || setting === null) {
    // Q-15 closed (owner 01/12/2026): the built-in template is the official form.
    template = DEFAULT_CONTRACT_TEMPLATE;
    isDraft = false;
  } else if (typeof setting === 'string') {
    template = setting;
    isDraft = true;
  } else if (typeof setting === 'object' && !Array.isArray(setting) &&
      'content' in setting && typeof setting.content === 'string' &&
      'isDraft' in setting && typeof setting.isDraft === 'boolean') {
    template = setting.content;
    isDraft = setting.isDraft;
  } else throw invalidTemplate();
  if (!template.trim() || template.includes('\0') || template.includes('{{{') || template.includes('}}}')) {
    throw invalidTemplate();
  }
  const placeholder = /{{\s*([^{}]*?)\s*}}/g;
  const remainder = template.replace(placeholder, (_whole, raw: string) => {
    if (!Object.hasOwn(values, raw.trim())) throw invalidTemplate();
    return '';
  });
  if (remainder.includes('{{') || remainder.includes('}}')) throw invalidTemplate();
  // Only normalize the recognizable ward, district, ... address sequence.
  if (!values['building.district'].trim()) {
    template = template.replace(/({{\s*building\.ward\s*}})[ \t]*,[ \t]*{{\s*building\.district\s*}}(?=[ \t]*,)/g, '$1');
  }
  let content = template.replace(placeholder, (_whole, raw: string) => values[raw.trim() as keyof ContractPrintValues]);
  if (isDraft && !content.startsWith(CONTRACT_DRAFT_LABEL)) content = `${CONTRACT_DRAFT_LABEL}\n\n${content}`;
  return { content, isDraft };
}
