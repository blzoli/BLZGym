import { useSQLiteContext } from 'expo-sqlite';
import { createContext, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react';

import { getWeightUnit, setWeightUnit } from '@/database';
import type { WeightUnit } from '@/weight-units';

type WeightUnitPreference = {
  unit: WeightUnit;
  busy: boolean;
  error: string | null;
  changeUnit: (unit: WeightUnit) => Promise<void>;
};

const WeightUnitContext = createContext<WeightUnitPreference | null>(null);

export function WeightUnitProvider({ children }: PropsWithChildren) {
  const db = useSQLiteContext();
  const [unit, setUnit] = useState<WeightUnit>('kg');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const saving = useRef(false);

  useEffect(() => {
    let active = true;
    void getWeightUnit(db).then((value) => {
      if (active) setUnit(value);
    }).catch(() => {
      if (active) setError('Could not load the weight unit.');
    }).finally(() => {
      if (active) setBusy(false);
    });
    return () => { active = false; };
  }, [db]);

  async function changeUnit(next: WeightUnit) {
    if (busy || saving.current) return;
    saving.current = true;
    setBusy(true);
    setError(null);
    try {
      await setWeightUnit(db, next);
      setUnit(next);
    } catch {
      setError('Could not save the weight unit.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return <WeightUnitContext.Provider value={{ unit, busy, error, changeUnit }}>{children}</WeightUnitContext.Provider>;
}

export function useWeightUnit() {
  const preference = useContext(WeightUnitContext);
  if (!preference) throw new Error('WeightUnitProvider is missing.');
  return preference;
}
