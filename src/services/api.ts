import { BloodPressureReading, Medication, BPReminder, WeightReading, HealthTip } from '../types';
import { mobileApi } from './mobileApi';

const TOKEN_KEY = 'vitaltrack_token';
const USER_KEY = 'vitaltrack_user';
const SESSION_EXPIRED_EVENT = 'vitaltrack:session-expired';

export interface AuthUser {
  id: number;
  name: string;
  email: string;
}

export type AiSource = 'gemini' | 'local';

export interface HealthInsightResult {
  text: string;
  source: AiSource;
}

export interface HealthTipsResult {
  tips: HealthTip[];
  source: AiSource;
}

export interface ApiClient {
  register(data: { name: string; email: string; password: string }): Promise<{ token: string; user: AuthUser }>;
  login(data: { email: string; password: string }): Promise<{ token: string; user: AuthUser }>;
  getReadings(): Promise<BloodPressureReading[]>;
  addReading(reading: BloodPressureReading): Promise<{ success: boolean }>;
  deleteReading(id: string): Promise<{ success: boolean }>;
  getMedications(): Promise<Medication[]>;
  addMedication(med: Medication): Promise<{ success: boolean }>;
  updateMedication(med: Medication): Promise<{ success: boolean }>;
  deleteMedication(id: string): Promise<{ success: boolean }>;
  getBPReminders(): Promise<BPReminder[]>;
  addBPReminder(reminder: BPReminder): Promise<{ success: boolean }>;
  updateBPReminder(reminder: BPReminder): Promise<{ success: boolean }>;
  deleteBPReminder(id: string): Promise<{ success: boolean }>;
  getWeightReadings(): Promise<WeightReading[]>;
  addWeightReading(reading: WeightReading): Promise<{ success: boolean; bmi: number }>;
  deleteWeightReading(id: string): Promise<{ success: boolean }>;
  getHealthInsight(): Promise<HealthInsightResult>;
  getHealthTips(): Promise<HealthTipsResult>;
}

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export const session = {
  save(token: string, user: AuthUser) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  },
  clear() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  },
  getToken(): string | null {
    return localStorage.getItem(TOKEN_KEY);
  },
  getUser(): AuthUser | null {
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && typeof parsed.email === 'string') {
        return parsed as AuthUser;
      }
    } catch {
      // Dados corrompidos: trata como sessão inválida.
    }
    return null;
  },
  onSessionExpired(handler: () => void): () => void {
    window.addEventListener(SESSION_EXPIRED_EVENT, handler);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, handler);
  }
};

async function readErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data = await res.json();
    if (data && typeof data.error === 'string' && data.error.trim()) return data.error;
  } catch {
    // Resposta sem JSON: usa a mensagem padrão.
  }
  return fallback;
}

function expireSession(): never {
  session.clear();
  window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  throw new ApiError('Sua sessão expirou. Entre novamente.', 401);
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  fallbackError = 'Não foi possível concluir a operação.'
): Promise<T> {
  const token = session.getToken();
  const headers = new Headers(options.headers);
  if (options.body !== undefined) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let res: Response;
  try {
    res = await fetch(path, { ...options, headers });
  } catch {
    throw new ApiError('Sem conexão com o servidor. Verifique sua internet e tente novamente.', 0);
  }

  if (!res.ok) {
    const message = await readErrorMessage(res, fallbackError);
    if (res.status === 401 && token) expireSession();
    throw new ApiError(message, res.status);
  }

  return res.json() as Promise<T>;
}

// Modo site/servidor: conversa com a API Express.
const remoteApi: ApiClient = {
  register(data: { name: string; email: string; password: string }) {
    return request<{ token: string; user: AuthUser }>(
      '/api/register',
      { method: 'POST', body: JSON.stringify(data) },
      'Não foi possível criar a conta.'
    );
  },

  login(data: { email: string; password: string }) {
    return request<{ token: string; user: AuthUser }>(
      '/api/login',
      { method: 'POST', body: JSON.stringify(data) },
      'Não foi possível entrar.'
    );
  },

  getReadings() {
    return request<BloodPressureReading[]>('/api/readings', {}, 'Não foi possível carregar as medições.');
  },

  addReading(reading: BloodPressureReading) {
    return request<{ success: boolean }>(
      '/api/readings',
      { method: 'POST', body: JSON.stringify(reading) },
      'Não foi possível salvar a medição.'
    );
  },

  deleteReading(id: string) {
    return request<{ success: boolean }>(
      `/api/readings/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      'Não foi possível excluir a medição.'
    );
  },

  getMedications() {
    return request<Medication[]>('/api/medications', {}, 'Não foi possível carregar os medicamentos.');
  },

  addMedication(med: Medication) {
    return request<{ success: boolean }>(
      '/api/medications',
      { method: 'POST', body: JSON.stringify(med) },
      'Não foi possível salvar o medicamento.'
    );
  },

  updateMedication(med: Medication) {
    return request<{ success: boolean }>(
      `/api/medications/${encodeURIComponent(med.id)}`,
      { method: 'PUT', body: JSON.stringify(med) },
      'Não foi possível atualizar o medicamento.'
    );
  },

  deleteMedication(id: string) {
    return request<{ success: boolean }>(
      `/api/medications/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      'Não foi possível excluir o medicamento.'
    );
  },

  getBPReminders() {
    return request<BPReminder[]>('/api/bp-reminders', {}, 'Não foi possível carregar os lembretes.');
  },

  addBPReminder(reminder: BPReminder) {
    return request<{ success: boolean }>(
      '/api/bp-reminders',
      { method: 'POST', body: JSON.stringify(reminder) },
      'Não foi possível salvar o lembrete.'
    );
  },

  updateBPReminder(reminder: BPReminder) {
    return request<{ success: boolean }>(
      `/api/bp-reminders/${encodeURIComponent(reminder.id)}`,
      { method: 'PUT', body: JSON.stringify(reminder) },
      'Não foi possível atualizar o lembrete.'
    );
  },

  deleteBPReminder(id: string) {
    return request<{ success: boolean }>(
      `/api/bp-reminders/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      'Não foi possível excluir o lembrete.'
    );
  },

  getWeightReadings() {
    return request<WeightReading[]>('/api/weight', {}, 'Não foi possível carregar os registros de peso.');
  },

  addWeightReading(reading: WeightReading) {
    return request<{ success: boolean; bmi: number }>(
      '/api/weight',
      { method: 'POST', body: JSON.stringify(reading) },
      'Não foi possível salvar o registro de peso.'
    );
  },

  deleteWeightReading(id: string) {
    return request<{ success: boolean }>(
      `/api/weight/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      'Não foi possível excluir o registro de peso.'
    );
  },

  getHealthInsight() {
    return request<HealthInsightResult>(
      '/api/ai/insight',
      { method: 'POST' },
      'Não foi possível gerar o insight agora.'
    );
  },

  getHealthTips() {
    return request<HealthTipsResult>(
      '/api/ai/tips',
      { method: 'POST' },
      'Não foi possível gerar as dicas agora.'
    );
  }
};

// O build do aplicativo Android (vite --mode mobile) usa o modo offline:
// os dados ficam no próprio aparelho e a VitalIA roda com a análise local.
const IS_MOBILE_BUILD = typeof __MOBILE_BUILD__ !== 'undefined' && __MOBILE_BUILD__;

export const api: ApiClient = IS_MOBILE_BUILD ? mobileApi : remoteApi;
