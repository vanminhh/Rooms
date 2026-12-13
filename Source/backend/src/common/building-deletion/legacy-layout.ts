/** The five historic models belong to buildings, not to reusable codes. */
export const LEGACY_ORIGIN_KEY = 'legacy_model_origin';
export const LEGACY_ORIGINS = ['CG01', 'DD01', 'HM01', 'HD01', 'TX01'] as const;
export const PARKING_ORIGINS = ['CG01', 'DD01', 'HM01'] as const;

export function legacyOrigin(code: string, settings: { value: unknown }[] | undefined): string | null {
  const value = settings?.[0]?.value;
  if (value !== undefined) return typeof value === 'string' && LEGACY_ORIGINS.includes(value as typeof LEGACY_ORIGINS[number]) ? value : null;
  return LEGACY_ORIGINS.includes(code as typeof LEGACY_ORIGINS[number]) ? code : null;
}
