import { Transform } from 'class-transformer';
function unique(items: string[]) {
  const names = items.map((x) => x.trim().replace(/\s+/g, ' '));
  return Array.from(new Map(names.map((x) => [x.toLowerCase(), x])).values());
}
export const NormalizeServices = () =>
  Transform(({ value }) =>
    Array.isArray(value) && value.every((x) => typeof x === 'string') ? unique(value) : value,
  );
export const NormalizeSkills = () =>
  Transform(({ value }) =>
    typeof value === 'string' ? unique(value.split(',')).filter(Boolean).join(', ') : value,
  );
