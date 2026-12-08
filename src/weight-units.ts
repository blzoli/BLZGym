export type WeightUnit = 'kg' | 'lbs';

const kilogramsPerPound = 0.45359237;

export const weightUnitNames: Record<WeightUnit, string> = { kg: 'kilograms', lbs: 'pounds' };

export function toDisplayWeight(kilograms: number, unit: WeightUnit) {
  return unit === 'lbs' ? kilograms / kilogramsPerPound : kilograms;
}

export function parseWeightInKilograms(text: string, unit: WeightUnit) {
  const value = text.trim().replace(',', '.');
  if (!value) return null;
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)) return NaN;
  const amount = Number(value);
  return unit === 'lbs' ? amount * kilogramsPerPound : amount;
}

export function formatWeightNumber(kilograms: number, unit: WeightUnit, kgFractionDigits = 3) {
  return toDisplayWeight(kilograms, unit).toLocaleString(undefined, {
    maximumFractionDigits: unit === 'lbs' ? 2 : kgFractionDigits,
  });
}

export function describeWeight(kilograms: number, unit: WeightUnit) {
  return `${formatWeightNumber(kilograms, unit)} ${unit}`;
}

export function formatWeightInput(kilograms: number, unit: WeightUnit) {
  return toDisplayWeight(kilograms, unit).toLocaleString('en-US', {
    useGrouping: false,
    ...(unit === 'lbs' ? { maximumFractionDigits: 2 } : { maximumSignificantDigits: 21 }),
  });
}
