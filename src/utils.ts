import { BloodPressureReading } from './types';

export const getBPStatus = (systolic: number, diastolic: number) => {
  if (systolic >= 180 || diastolic >= 120) return { label: 'Crise Hipertensiva', color: 'text-red-600', bg: 'bg-red-100', status: 'crisis' };
  if (systolic >= 140 || diastolic >= 90) return { label: 'Hipertensão Estágio 2', color: 'text-red-500', bg: 'bg-red-50', status: 'high-stage-2' };
  if (systolic >= 130 || diastolic >= 80) return { label: 'Hipertensão Estágio 1', color: 'text-orange-500', bg: 'bg-orange-50', status: 'high-stage-1' };
  if (systolic >= 120 && diastolic < 80) return { label: 'Elevada', color: 'text-yellow-600', bg: 'bg-yellow-50', status: 'elevated' };
  return { label: 'Normal', color: 'text-emerald-600', bg: 'bg-emerald-50', status: 'normal' };
};

export const formatBP = (systolic: number, diastolic: number) => `${systolic}/${diastolic}`;
