import { createContext, useContext, type ReactNode } from 'react';
import type { Couple } from './schemas';

export interface LinkedCouple {
  userId: string;
  partnerId: string;
  couple: Couple;
}

const CoupleContext = createContext<LinkedCouple | null>(null);

export function CoupleProvider({ value, children }: { value: LinkedCouple; children: ReactNode }) {
  return <CoupleContext.Provider value={value}>{children}</CoupleContext.Provider>;
}

/** Datos de la pareja vinculada. Solo disponible dentro de las pestañas. */
export function useLinkedCouple(): LinkedCouple {
  const ctx = useContext(CoupleContext);
  if (!ctx) throw new Error('useLinkedCouple debe usarse dentro de CoupleProvider');
  return ctx;
}
