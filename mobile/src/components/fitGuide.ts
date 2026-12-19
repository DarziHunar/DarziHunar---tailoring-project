import type { MeasurementProfile, MeasurementGarmentType } from '../services/measurementsService';
export type Draft = Pick<MeasurementProfile, 'measurements' | 'garmentType' | 'audience'> & {
  unit: 'cm' | 'in';
};
export const chart = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
// Illustrative drafting blocks only, never customer data. Require a deliberate size choice.
// Each array gives reference height, torso girth, waist, hip, shoulder and inseam in cm.
const blocks = {
  WOMEN: [164, 92, 76, 100, 38, 76],
  MEN: [176, 100, 86, 102, 45, 82],
  TEENAGERS: [154, 80, 68, 85, 35, 71],
  CHILDREN: [112, 59, 55, 63, 26, 45],
};
export function example(p: Draft, size: string, fields: string[]) {
  const i = chart.indexOf(size);
  if (!p.audience || i < 0) return {};
  const youth = p.audience === 'CHILDREN' || p.audience === 'TEENAGERS';
  const [h, c, w, b, s, l] = blocks[p.audience];
  const grow = youth ? (i - 2) * (p.audience === 'CHILDREN' ? 10 : 6) : 0,
    step = (i - 2) * (youth ? 4 : 6);
  const sample: Record<string, number> = {
    height: h + grow,
    chest: c + step,
    bust: c + step,
    waist: w + step,
    hip: b + step,
    shoulder: s + step * 0.24,
    inseam: l + grow * 0.52,
    neck: (c + step) * 0.37,
    underBust: (c + step) * 0.86,
    thigh: (b + step) * 0.55,
    ankle: (h + grow) * 0.13,
    outseam: l + grow * 0.52 + 0.1 * (h + grow),
    sleeveLength: (h + grow) * (p.garmentType === 'BLOUSE' ? 0.11 : 0.3),
  };
  const key = p.garmentType.toLowerCase() + 'Length';
  sample[key] =
    (h + grow) *
    { SHIRT: 0.41, TROUSERS: 0.55, KURTA: 0.55, DRESS: 0.62, SHERWANI: 0.57, BLOUSE: 0.205 }[p.garmentType];
  return Object.fromEntries(
    [...new Set([...fields, 'height', 'hip'])]
      .filter((k) => Number.isFinite(sample[k]))
      .map((k) => [k, Math.round(sample[k])]),
  );
}
export function matching(p: Draft, profiles: MeasurementProfile[], keys: string[]) {
  const score = (q: MeasurementProfile) => keys.filter((k) => q.measurements[k] > 0).length;
  return profiles
    .filter((q) => q.garmentType === p.garmentType && q.audience === p.audience && score(q) > 0)
    .sort((a, b) => score(b) - score(a) || Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}
export function family(name: string): MeasurementGarmentType {
  if (/trouser|jeans/i.test(name)) return 'TROUSERS';
  if (/blouse/i.test(name)) return 'BLOUSE';
  if (/kurta|kurti|tunic/i.test(name)) return 'KURTA';
  if (/jacket|blazer/i.test(name)) return 'SHIRT';
  if (/gown|skirt|frock|dress|suit|lehenga|co-ord/i.test(name)) return 'DRESS';
  if (/sherwani/i.test(name)) return 'SHERWANI';
  return 'SHIRT';
}
export const guidance: Record<string, string> = {
  waist: 'Circle your natural waist without tightening the tape.',
  bust: 'Keep the tape level around the fullest part.',
  chest: 'Measure around the chest just below the underarms.',
  hip: 'Measure around the widest part, feet together.',
  shoulder: 'Across the back, shoulder tip to shoulder tip.',
  inseam: 'Measure down the inside leg to the desired hem.',
  height: 'Stand barefoot against a wall. Measure floor to crown.',
  sleeveLength: 'From shoulder tip to cuff with your elbow bent slightly.',
};
