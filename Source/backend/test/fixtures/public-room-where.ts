type Where = Record<string, unknown>;

// Evaluate the public inventory's Prisma predicates against ordinary room and building fixtures.
export function matches(row: unknown, where: Where): boolean {
  return Object.entries(where).every(([key, cond]) => {
    if (key === 'AND') return (cond as Where[]).every((c) => matches(row, c));
    if (key === 'OR') return (cond as Where[]).some((c) => matches(row, c));
    if (key === 'NOT') return !matches(row, cond as Where);
    const value = (row as Where)[key];
    if (cond !== null && typeof cond === 'object' && !Array.isArray(cond) && !(cond instanceof Date)) {
      const filter = cond as Where;
      if ('equals' in filter) return value === filter.equals;
      if ('not' in filter) return value !== filter.not;
      if ('in' in filter) return (filter.in as unknown[]).includes(value);
      if ('lte' in filter) return (value as Date).getTime() <= (filter.lte as Date).getTime();
      if ('none' in filter) return !((value ?? []) as unknown[]).some((item) => matches(item, filter.none as Where));
      if ('some' in filter) return ((value ?? []) as unknown[]).some((item) => matches(item, filter.some as Where));
      return matches(value, filter);
    }
    return value === cond;
  });
}
