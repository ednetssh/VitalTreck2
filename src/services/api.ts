import { BloodPressureReading, Medication, BPReminder, WeightReading } from '../types';

const getAuthHeader = () => {
  const token = localStorage.getItem('vitaltrack_token');
  return token ? { 'Authorization': `Bearer ${token}` } : {};
};

export const api = {
  async register(data: any) {
    const res = await fetch('/api/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error((await res.json()).error);
    return res.json();
  },

  async login(data: any) {
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error((await res.json()).error);
    return res.json();
  },

  async getReadings(): Promise<BloodPressureReading[]> {
    const res = await fetch('/api/readings', {
      headers: { ...getAuthHeader() }
    });
    if (!res.ok) throw new Error('Failed to fetch readings');
    return res.json();
  },

  async addReading(reading: BloodPressureReading) {
    const res = await fetch('/api/readings', {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        ...getAuthHeader()
      },
      body: JSON.stringify(reading)
    });
    if (!res.ok) throw new Error('Failed to add reading');
    return res.json();
  },

  async deleteReading(id: string) {
    const res = await fetch(`/api/readings/${id}`, {
      method: 'DELETE',
      headers: { ...getAuthHeader() }
    });
    if (!res.ok) throw new Error('Failed to delete reading');
    return res.json();
  },

  async getMedications(): Promise<Medication[]> {
    const res = await fetch('/api/medications', {
      headers: { ...getAuthHeader() }
    });
    if (!res.ok) throw new Error('Failed to fetch medications');
    return res.json();
  },

  async addMedication(med: Medication) {
    const res = await fetch('/api/medications', {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        ...getAuthHeader()
      },
      body: JSON.stringify(med)
    });
    if (!res.ok) throw new Error('Failed to add medication');
    return res.json();
  },

  async updateMedication(med: Medication) {
    const res = await fetch(`/api/medications/${med.id}`, {
      method: 'PUT',
      headers: { 
        'Content-Type': 'application/json',
        ...getAuthHeader()
      },
      body: JSON.stringify(med)
    });
    if (!res.ok) throw new Error('Failed to update medication');
    return res.json();
  },

  async deleteMedication(id: string) {
    const res = await fetch(`/api/medications/${id}`, {
      method: 'DELETE',
      headers: { ...getAuthHeader() }
    });
    if (!res.ok) throw new Error('Failed to delete medication');
    return res.json();
  },

  async getBPReminders(): Promise<BPReminder[]> {
    const res = await fetch('/api/bp-reminders', {
      headers: { ...getAuthHeader() }
    });
    if (!res.ok) throw new Error('Failed to fetch BP reminders');
    return res.json();
  },

  async addBPReminder(reminder: BPReminder) {
    const res = await fetch('/api/bp-reminders', {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        ...getAuthHeader()
      },
      body: JSON.stringify(reminder)
    });
    if (!res.ok) throw new Error('Failed to add BP reminder');
    return res.json();
  },

  async updateBPReminder(reminder: BPReminder) {
    const res = await fetch(`/api/bp-reminders/${reminder.id}`, {
      method: 'PUT',
      headers: { 
        'Content-Type': 'application/json',
        ...getAuthHeader()
      },
      body: JSON.stringify(reminder)
    });
    if (!res.ok) throw new Error('Failed to update BP reminder');
    return res.json();
  },

  async deleteBPReminder(id: string) {
    const res = await fetch(`/api/bp-reminders/${id}`, {
      method: 'DELETE',
      headers: { ...getAuthHeader() }
    });
    if (!res.ok) throw new Error('Failed to delete BP reminder');
    return res.json();
  },

  async getWeightReadings(): Promise<WeightReading[]> {
    const res = await fetch('/api/weight', {
      headers: { ...getAuthHeader() }
    });
    if (!res.ok) throw new Error('Failed to fetch weight readings');
    return res.json();
  },

  async addWeightReading(reading: WeightReading) {
    const res = await fetch('/api/weight', {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        ...getAuthHeader()
      },
      body: JSON.stringify(reading)
    });
    if (!res.ok) throw new Error('Failed to add weight reading');
    return res.json();
  },

  async deleteWeightReading(id: string) {
    const res = await fetch(`/api/weight/${id}`, {
      method: 'DELETE',
      headers: { ...getAuthHeader() }
    });
    if (!res.ok) throw new Error('Failed to delete weight reading');
    return res.json();
  }
};
