import type { BloodPressureReading, Medication, BPReminder, WeightReading } from '../types';
import type { ApiClient, AuthUser } from './api';
import { generateLocalInsight, generateLocalTips } from '../../localAi.ts';

/**
 * Modo celular (offline): implementa a mesma interface da API do servidor,
 * mas guarda tudo no armazenamento local do aparelho. Nenhum dado sai do
 * celular e a VitalIA usa a análise local.
 */

const DB_KEY = 'vitaltrack_mobile_db_v1';
const USER_KEY = 'vitaltrack_user';
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const PASSWORD_ITERATIONS = 120_000;

interface StoredUser extends AuthUser {
  passwordHash: string;
  salt: string;
}

interface StoredReading extends BloodPressureReading {
  userId: number;
}

interface StoredMedication extends Medication {
  userId: number;
}

interface StoredReminder extends BPReminder {
  userId: number;
}

interface StoredWeight extends WeightReading {
  userId: number;
}

interface MobileDb {
  users: StoredUser[];
  readings: StoredReading[];
  medications: StoredMedication[];
  bpReminders: StoredReminder[];
  weightReadings: StoredWeight[];
  nextUserId: number;
}

function emptyDb(): MobileDb {
  return {
    users: [],
    readings: [],
    medications: [],
    bpReminders: [],
    weightReadings: [],
    nextUserId: 1,
  };
}

function loadDb(): MobileDb {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MobileDb>;
      if (parsed && Array.isArray(parsed.users)) {
        return { ...emptyDb(), ...parsed } as MobileDb;
      }
    }
  } catch {
    // Banco local corrompido: começa vazio em vez de travar o app.
  }
  return emptyDb();
}

function saveDb(db: MobileDb) {
  localStorage.setItem(DB_KEY, JSON.stringify(db));
}

function currentUser(): AuthUser {
  try {
    const raw = localStorage.getItem(USER_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.id === 'number' && typeof parsed.email === 'string') {
        return { id: parsed.id, name: String(parsed.name ?? ''), email: parsed.email };
      }
    }
  } catch {
    // Sessão ilegível: trata como ausente.
  }
  throw new Error('Sua sessão expirou. Entre novamente.');
}

/* --------------------------- Validação e utilidades ----------------------- */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isIntInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function isNumberInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function isValidTimestamp(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value > 0 &&
    value <= Date.now() + 24 * 60 * 60 * 1000
  );
}

function isValidId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 64;
}

function cleanText(value: unknown, maxLength: number, minLength = 1): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed.length < minLength || trimmed.length > maxLength) return null;
  return trimmed;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function randomHex(byteCount: number): string {
  const bytes = new Uint8Array(byteCount);
  crypto.getRandomValues(bytes);
  return toHex(bytes);
}

async function hashPassword(password: string, saltHex: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: fromHex(saltHex), iterations: PASSWORD_ITERATIONS, hash: 'SHA-256' },
    key,
    256
  );
  return toHex(new Uint8Array(bits));
}

function toReading(r: StoredReading): BloodPressureReading {
  return {
    id: r.id,
    systolic: r.systolic,
    diastolic: r.diastolic,
    pulse: r.pulse,
    timestamp: r.timestamp,
    ...(r.notes ? { notes: r.notes } : {}),
  };
}

function toMedication(m: StoredMedication): Medication {
  return {
    id: m.id,
    name: m.name,
    dosage: m.dosage,
    time: m.time,
    isActive: m.isActive,
    ...(m.lastTaken !== undefined && m.lastTaken !== null ? { lastTaken: m.lastTaken } : {}),
  };
}

function toReminder(r: StoredReminder): BPReminder {
  return {
    id: r.id,
    time: r.time,
    isActive: r.isActive,
    ...(r.lastNotified !== undefined && r.lastNotified !== null ? { lastNotified: r.lastNotified } : {}),
  };
}

function toWeight(w: StoredWeight): WeightReading {
  return { id: w.id, weight: w.weight, height: w.height, bmi: w.bmi, timestamp: w.timestamp };
}

function validateMedication(med: Medication) {
  if (!isRecord(med)) throw new Error('Dados do medicamento inválidos.');
  if (!isValidId(med.id)) throw new Error('Registro inválido.');
  const name = cleanText(med.name, 100);
  if (!name) throw new Error('Informe o nome do medicamento.');
  const dosage = cleanText(med.dosage, 80);
  if (!dosage) throw new Error('Informe a dosagem do medicamento.');
  if (typeof med.time !== 'string' || !TIME_PATTERN.test(med.time)) {
    throw new Error('Horário inválido. Use o formato HH:MM.');
  }
  if (typeof med.isActive !== 'boolean') throw new Error('Situação do lembrete inválida.');
  let lastTaken: number | undefined;
  if (med.lastTaken !== undefined && med.lastTaken !== null) {
    if (!isValidTimestamp(med.lastTaken)) throw new Error('Data de uso inválida.');
    lastTaken = med.lastTaken;
  }
  return { id: med.id, name, dosage, time: med.time, isActive: med.isActive, lastTaken };
}

function validateReminder(reminder: BPReminder) {
  if (!isRecord(reminder)) throw new Error('Dados do lembrete inválidos.');
  if (!isValidId(reminder.id)) throw new Error('Registro inválido.');
  if (typeof reminder.time !== 'string' || !TIME_PATTERN.test(reminder.time)) {
    throw new Error('Horário inválido. Use o formato HH:MM.');
  }
  if (typeof reminder.isActive !== 'boolean') throw new Error('Situação do lembrete inválida.');
  let lastNotified: number | undefined;
  if (reminder.lastNotified !== undefined && reminder.lastNotified !== null) {
    if (!isValidTimestamp(reminder.lastNotified)) throw new Error('Data de notificação inválida.');
    lastNotified = reminder.lastNotified;
  }
  return { id: reminder.id, time: reminder.time, isActive: reminder.isActive, lastNotified };
}

function readingsOf(db: MobileDb, userId: number, limit?: number): BloodPressureReading[] {
  const sorted = db.readings
    .filter((r) => r.userId === userId)
    .sort((a, b) => b.timestamp - a.timestamp)
    .map(toReading);
  return limit === undefined ? sorted : sorted.slice(0, limit);
}

/* -------------------------------- API local ------------------------------- */

export const mobileApi: ApiClient = {
  async register(data) {
    if (!isRecord(data)) throw new Error('Dados de cadastro inválidos.');
    const name = cleanText(data.name, 100, 2);
    const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
    const password = data.password;
    if (!name) throw new Error('Informe seu nome completo.');
    if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
      throw new Error('Informe um e-mail válido.');
    }
    if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
      throw new Error('A senha deve ter entre 8 e 128 caracteres.');
    }

    const before = loadDb();
    if (before.users.some((u) => u.email === email)) {
      throw new Error('Este e-mail já está cadastrado.');
    }
    const salt = randomHex(16);
    const passwordHash = await hashPassword(password, salt);

    // Recarrega depois do hash para não sobrescrever algo salvo nesse meio-tempo.
    const db = loadDb();
    if (db.users.some((u) => u.email === email)) {
      throw new Error('Este e-mail já está cadastrado.');
    }
    const user: StoredUser = { id: db.nextUserId, name, email, passwordHash, salt };
    db.users.push(user);
    db.nextUserId += 1;
    saveDb(db);
    return {
      token: `local-${randomHex(16)}`,
      user: { id: user.id, name: user.name, email: user.email },
    };
  },

  async login(data) {
    if (!isRecord(data)) throw new Error('Dados de acesso inválidos.');
    const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
    const password = data.password;
    if (!email || typeof password !== 'string' || password.length === 0) {
      throw new Error('Informe e-mail e senha.');
    }
    const user = loadDb().users.find((u) => u.email === email);
    const matches = user ? (await hashPassword(password, user.salt)) === user.passwordHash : false;
    if (!user || !matches) throw new Error('E-mail ou senha inválidos.');
    return {
      token: `local-${randomHex(16)}`,
      user: { id: user.id, name: user.name, email: user.email },
    };
  },

  async getReadings() {
    const user = currentUser();
    return readingsOf(loadDb(), user.id);
  },

  async addReading(reading) {
    const user = currentUser();
    if (!isRecord(reading)) throw new Error('Dados da medição inválidos.');
    const { id, systolic, diastolic, pulse, timestamp } = reading;
    if (!isValidId(id)) throw new Error('Registro inválido.');
    if (!isIntInRange(systolic, 50, 300)) {
      throw new Error('A pressão sistólica deve estar entre 50 e 300 mmHg.');
    }
    if (!isIntInRange(diastolic, 30, 200)) {
      throw new Error('A pressão diastólica deve estar entre 30 e 200 mmHg.');
    }
    if (systolic <= diastolic) {
      throw new Error('A pressão sistólica deve ser maior que a diastólica.');
    }
    if (!isIntInRange(pulse, 30, 250)) {
      throw new Error('O pulso deve estar entre 30 e 250 batimentos por minuto.');
    }
    if (!isValidTimestamp(timestamp)) throw new Error('Data da medição inválida.');

    let notes: string | null = null;
    if (reading.notes !== undefined && reading.notes !== null) {
      if (typeof reading.notes !== 'string') throw new Error('Dados da medição inválidos.');
      const trimmed = reading.notes.trim();
      if (trimmed.length > 500) throw new Error('As observações devem ter no máximo 500 caracteres.');
      notes = trimmed.length > 0 ? trimmed : null;
    }

    const db = loadDb();
    if (db.readings.some((r) => r.id === id)) {
      throw new Error('Já existe uma medição com este identificador.');
    }
    db.readings.push({ id, userId: user.id, systolic, diastolic, pulse, timestamp, notes: notes ?? undefined });
    saveDb(db);
    return { success: true };
  },

  async deleteReading(id) {
    const user = currentUser();
    const db = loadDb();
    const before = db.readings.length;
    db.readings = db.readings.filter((r) => !(r.id === id && r.userId === user.id));
    if (db.readings.length === before) throw new Error('Medição não encontrada.');
    saveDb(db);
    return { success: true };
  },

  async getMedications() {
    const user = currentUser();
    return loadDb()
      .medications.filter((m) => m.userId === user.id)
      .sort((a, b) => a.time.localeCompare(b.time))
      .map(toMedication);
  },

  async addMedication(med) {
    const user = currentUser();
    const clean = validateMedication(med);
    const db = loadDb();
    if (db.medications.some((m) => m.id === clean.id)) {
      throw new Error('Já existe um medicamento com este identificador.');
    }
    db.medications.push({ ...clean, userId: user.id });
    saveDb(db);
    return { success: true };
  },

  async updateMedication(med) {
    const user = currentUser();
    const clean = validateMedication(med);
    const db = loadDb();
    const index = db.medications.findIndex((m) => m.id === clean.id && m.userId === user.id);
    if (index < 0) throw new Error('Medicamento não encontrado.');
    db.medications[index] = {
      ...db.medications[index],
      name: clean.name,
      dosage: clean.dosage,
      time: clean.time,
      isActive: clean.isActive,
      lastTaken: clean.lastTaken,
    };
    saveDb(db);
    return { success: true };
  },

  async deleteMedication(id) {
    const user = currentUser();
    const db = loadDb();
    const before = db.medications.length;
    db.medications = db.medications.filter((m) => !(m.id === id && m.userId === user.id));
    if (db.medications.length === before) throw new Error('Medicamento não encontrado.');
    saveDb(db);
    return { success: true };
  },

  async getBPReminders() {
    const user = currentUser();
    return loadDb()
      .bpReminders.filter((r) => r.userId === user.id)
      .sort((a, b) => a.time.localeCompare(b.time))
      .map(toReminder);
  },

  async addBPReminder(reminder) {
    const user = currentUser();
    const clean = validateReminder(reminder);
    const db = loadDb();
    if (db.bpReminders.some((r) => r.id === clean.id)) {
      throw new Error('Já existe um lembrete com este identificador.');
    }
    db.bpReminders.push({ ...clean, userId: user.id });
    saveDb(db);
    return { success: true };
  },

  async updateBPReminder(reminder) {
    const user = currentUser();
    const clean = validateReminder(reminder);
    const db = loadDb();
    const index = db.bpReminders.findIndex((r) => r.id === clean.id && r.userId === user.id);
    if (index < 0) throw new Error('Lembrete não encontrado.');
    db.bpReminders[index] = {
      ...db.bpReminders[index],
      time: clean.time,
      isActive: clean.isActive,
      lastNotified: clean.lastNotified,
    };
    saveDb(db);
    return { success: true };
  },

  async deleteBPReminder(id) {
    const user = currentUser();
    const db = loadDb();
    const before = db.bpReminders.length;
    db.bpReminders = db.bpReminders.filter((r) => !(r.id === id && r.userId === user.id));
    if (db.bpReminders.length === before) throw new Error('Lembrete não encontrado.');
    saveDb(db);
    return { success: true };
  },

  async getWeightReadings() {
    const user = currentUser();
    return loadDb()
      .weightReadings.filter((w) => w.userId === user.id)
      .sort((a, b) => b.timestamp - a.timestamp)
      .map(toWeight);
  },

  async addWeightReading(reading) {
    const user = currentUser();
    if (!isRecord(reading)) throw new Error('Dados do registro de peso inválidos.');
    const { id, weight, height, timestamp } = reading;
    if (!isValidId(id)) throw new Error('Registro inválido.');
    if (!isNumberInRange(weight, 20, 500)) throw new Error('O peso deve estar entre 20 e 500 kg.');
    if (!isNumberInRange(height, 50, 250)) throw new Error('A altura deve estar entre 50 e 250 cm.');
    if (!isValidTimestamp(timestamp)) throw new Error('Data do registro inválida.');

    // O IMC é sempre calculado aqui, nunca aceito do formulário.
    const heightInMeters = height / 100;
    const bmi = Math.round((weight / (heightInMeters * heightInMeters)) * 10) / 10;

    const db = loadDb();
    if (db.weightReadings.some((w) => w.id === id)) {
      throw new Error('Já existe um registro de peso com este identificador.');
    }
    db.weightReadings.push({ id, userId: user.id, weight, height, bmi, timestamp });
    saveDb(db);
    return { success: true, bmi };
  },

  async deleteWeightReading(id) {
    const user = currentUser();
    const db = loadDb();
    const before = db.weightReadings.length;
    db.weightReadings = db.weightReadings.filter((w) => !(w.id === id && w.userId === user.id));
    if (db.weightReadings.length === before) throw new Error('Registro de peso não encontrado.');
    saveDb(db);
    return { success: true };
  },

  async getHealthInsight() {
    const user = currentUser();
    const readings = readingsOf(loadDb(), user.id, 10);
    if (readings.length === 0) {
      throw new Error('Registre pelo menos uma medição antes de gerar o insight.');
    }
    return { text: generateLocalInsight(readings), source: 'local' };
  },

  async getHealthTips() {
    const user = currentUser();
    const db = loadDb();
    const readings = readingsOf(db, user.id, 10);
    const latestWeight = db.weightReadings
      .filter((w) => w.userId === user.id)
      .sort((a, b) => b.timestamp - a.timestamp)[0];
    const hasActiveMedication = db.medications.some((m) => m.userId === user.id && m.isActive);
    const tips = generateLocalTips(readings, {
      bmi: latestWeight?.bmi ?? null,
      hasActiveMedication,
      seed: readings.length + new Date().getDate(),
    });
    return { tips, source: 'local' };
  },
};
