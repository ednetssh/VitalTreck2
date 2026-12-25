export interface BloodPressureReading {
  id: string;
  systolic: number;
  diastolic: number;
  pulse: number;
  timestamp: number;
  notes?: string;
}

export interface HealthInsight {
  status: 'normal' | 'elevated' | 'high-stage-1' | 'high-stage-2' | 'crisis';
  message: string;
  recommendation: string;
}

export interface Medication {
  id: string;
  name: string;
  dosage: string;
  time: string; // HH:mm format
  isActive: boolean;
  lastTaken?: number;
}

export interface MedicationReminder {
  id: string;
  medicationId: string;
  timestamp: number;
  status: 'pending' | 'taken' | 'skipped';
}

export interface BPReminder {
  id: string;
  time: string; // HH:mm format
  isActive: boolean;
  lastNotified?: number;
}

export interface WeightReading {
  id: string;
  weight: number;
  height: number;
  bmi: number;
  timestamp: number;
}

export interface HealthTip {
  title: string;
  content: string;
  category: string;
}
