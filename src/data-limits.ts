export const maxBackupFieldLength = 2000;
export const maxBodyWeightKg = 600;

export function isBodyWeightKg(weight: number) {
  return Number.isFinite(weight) && weight >= 0 && weight <= maxBodyWeightKg;
}
