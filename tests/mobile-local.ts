import assert from 'node:assert/strict';

/**
 * Testa o modo celular offline (src/services/mobileApi.ts) sem precisar de
 * Android: usa um armazenamento local em memória no lugar do aparelho.
 */

class MemoryStorage {
  private store = new Map<string, string>();

  get length() {
    return this.store.size;
  }

  clear() {
    this.store.clear();
  }

  getItem(key: string) {
    return this.store.get(key) ?? null;
  }

  key(index: number) {
    return Array.from(this.store.keys())[index] ?? null;
  }

  removeItem(key: string) {
    this.store.delete(key);
  }

  setItem(key: string, value: string) {
    this.store.set(key, String(value));
  }
}

const storage = new MemoryStorage();
(globalThis as unknown as { localStorage: MemoryStorage }).localStorage = storage;

const { mobileApi } = await import('../src/services/mobileApi.ts');

type Auth = { token: string; user: { id: number; name: string; email: string } };

function useSession(auth: Auth) {
  storage.setItem('vitaltrack_token', auth.token);
  storage.setItem('vitaltrack_user', JSON.stringify(auth.user));
}

const now = Date.now();
const newId = () => crypto.randomUUID();

// Cadastro e login (senha nunca fica salva em texto puro)
await assert.rejects(
  mobileApi.register({ name: 'Ana', email: 'ana@example.com', password: '123' }),
  /8 e 128/
);
await assert.rejects(
  mobileApi.register({ name: 'Ana', email: 'email-invalido', password: 'senha-forte-123' }),
  /e-mail válido/
);
const ana = await mobileApi.register({
  name: 'Ana Silva',
  email: 'Ana@Example.com',
  password: 'senha-forte-123',
});
assert.equal(ana.user.email, 'ana@example.com');
await assert.rejects(
  mobileApi.register({ name: 'Outra Ana', email: 'ANA@example.com', password: 'senha-forte-123' }),
  /já está cadastrado/
);
const storedDb = storage.getItem('vitaltrack_mobile_db_v1') ?? '';
assert.ok(!storedDb.includes('senha-forte-123'));
assert.ok(storedDb.includes('passwordHash'));

await assert.rejects(
  mobileApi.login({ email: 'ana@example.com', password: 'errada-123' }),
  /inválidos/
);
const login = await mobileApi.login({ email: 'ANA@example.com', password: 'senha-forte-123' });
useSession(login);

// Sem sessão, os dados ficam bloqueados
storage.removeItem('vitaltrack_user');
await assert.rejects(mobileApi.getReadings(), /sessão expirou/i);
useSession(login);

// Medições: validação e gravação
const readingId = newId();
await assert.rejects(
  mobileApi.addReading({ id: readingId, systolic: 999, diastolic: 80, pulse: 70, timestamp: now }),
  /50 e 300/
);
await assert.rejects(
  mobileApi.addReading({ id: readingId, systolic: 70, diastolic: 90, pulse: 70, timestamp: now }),
  /maior que a diastólica/
);
await assert.rejects(
  mobileApi.addReading({ id: readingId, systolic: 120, diastolic: 80, pulse: 10, timestamp: now }),
  /30 e 250/
);
await assert.rejects(
  mobileApi.addReading({
    id: readingId,
    systolic: 120,
    diastolic: 80,
    pulse: 70,
    timestamp: now + 10 * 86_400_000,
  }),
  /Data da medição inválida/
);
await mobileApi.addReading({
  id: readingId,
  systolic: 150,
  diastolic: 95,
  pulse: 88,
  timestamp: now,
  notes: '  Após café  ',
});
let readings = await mobileApi.getReadings();
assert.equal(readings.length, 1);
assert.equal(readings[0].notes, 'Após café');
assert.equal((readings[0] as unknown as Record<string, unknown>).userId, undefined);

// Peso e IMC: o IMC enviado é ignorado e o correto é calculado
const weightId = newId();
await assert.rejects(
  mobileApi.addWeightReading({ id: weightId, weight: 70, height: 0, bmi: 0, timestamp: now }),
  /50 e 250/
);
const weightResult = await mobileApi.addWeightReading({
  id: weightId,
  weight: 70,
  height: 175,
  bmi: 999,
  timestamp: now,
});
assert.equal(weightResult.bmi, 22.9);
const weights = await mobileApi.getWeightReadings();
assert.equal(weights.length, 1);
assert.equal(weights[0].bmi, 22.9);

// Medicamentos
const medId = newId();
await assert.rejects(
  mobileApi.addMedication({ id: medId, name: 'Losartana', dosage: '50mg', time: '25:99', isActive: true }),
  /Horário inválido/
);
await assert.rejects(
  mobileApi.addMedication({ id: medId, name: '   ', dosage: '50mg', time: '08:00', isActive: true }),
  /nome do medicamento/
);
await mobileApi.addMedication({ id: medId, name: 'Losartana', dosage: '50mg', time: '08:00', isActive: true });
let meds = await mobileApi.getMedications();
assert.equal(meds.length, 1);
assert.equal(meds[0].isActive, true);
await mobileApi.updateMedication({ ...meds[0], lastTaken: now });
meds = await mobileApi.getMedications();
assert.equal(meds[0].lastTaken, now);

// Lembretes de pressão
const reminderId = newId();
await assert.rejects(
  mobileApi.addBPReminder({ id: reminderId, time: 'aleatorio', isActive: true }),
  /Horário inválido/
);
await mobileApi.addBPReminder({ id: reminderId, time: '07:30', isActive: true });
await mobileApi.updateBPReminder({ id: reminderId, time: '07:45', isActive: false });
const reminders = await mobileApi.getBPReminders();
assert.equal(reminders[0].time, '07:45');
assert.equal(reminders[0].isActive, false);

// VitalIA no aparelho: análise local, sem chave
const insight = await mobileApi.getHealthInsight();
assert.equal(insight.source, 'local');
assert.match(insight.text, /150\/95 mmHg/);
assert.match(insight.text, /hipertensão estágio 2/i);
const tips = await mobileApi.getHealthTips();
assert.equal(tips.source, 'local');
assert.equal(tips.tips.length, 5);
assert.deepEqual(
  tips.tips.map((tip) => tip.category),
  ['Alimentação', 'Exercícios', 'Sono', 'Estresse', 'Geral']
);
assert.match(tips.tips[4].title, /consulta/i);

// Outra conta no mesmo aparelho não vê nem altera os dados da Ana
const bob = await mobileApi.register({
  name: 'Bob Souza',
  email: 'bob@example.com',
  password: 'outra-senha-123',
});
useSession(bob);
assert.equal((await mobileApi.getReadings()).length, 0);
assert.equal((await mobileApi.getWeightReadings()).length, 0);
assert.equal((await mobileApi.getMedications()).length, 0);
assert.equal((await mobileApi.getBPReminders()).length, 0);
await assert.rejects(mobileApi.deleteReading(readingId), /não encontrada/);
await assert.rejects(mobileApi.deleteWeightReading(weightId), /não encontrado/);
await assert.rejects(
  mobileApi.updateMedication({ id: medId, name: 'Hack', dosage: '1', time: '08:00', isActive: true }),
  /não encontrado/
);
await assert.rejects(mobileApi.getHealthInsight(), /pelo menos uma medição/);
const bobTips = await mobileApi.getHealthTips();
assert.equal(bobTips.source, 'local');
assert.equal(bobTips.tips.length, 5);
assert.equal(bobTips.tips[4].title, 'Comece registrando suas medições');

// Leitura em faixa de crise prioriza atendimento médico
const crisisId = newId();
await mobileApi.addReading({
  id: crisisId,
  systolic: 185,
  diastolic: 120,
  pulse: 92,
  timestamp: now,
});
const crisisInsight = await mobileApi.getHealthInsight();
assert.match(crisisInsight.text, /crise hipertensiva/i);
assert.match(crisisInsight.text, /atendimento médico agora/i);
const crisisTips = await mobileApi.getHealthTips();
assert.equal(crisisTips.tips[4].title, 'Procure atendimento agora');
assert.match(crisisTips.tips[1].title, /Adie o exercício intenso/);

// Persistência: sair e entrar de novo mantém os dados salvos no aparelho
storage.removeItem('vitaltrack_token');
storage.removeItem('vitaltrack_user');
const loginAgain = await mobileApi.login({ email: 'ana@example.com', password: 'senha-forte-123' });
useSession(loginAgain);
readings = await mobileApi.getReadings();
assert.equal(readings.length, 1);
assert.equal((await mobileApi.getMedications()).length, 1);
assert.equal((await mobileApi.getWeightReadings()).length, 1);

// Exclusões funcionam para a dona dos dados
await mobileApi.deleteReading(readingId);
await assert.rejects(mobileApi.deleteReading(readingId), /não encontrada/);
await mobileApi.deleteWeightReading(weightId);
await mobileApi.deleteMedication(medId);
await mobileApi.deleteBPReminder(reminderId);
assert.equal((await mobileApi.getReadings()).length, 0);
assert.equal((await mobileApi.getMedications()).length, 0);
assert.equal((await mobileApi.getWeightReadings()).length, 0);
assert.equal((await mobileApi.getBPReminders()).length, 0);

console.log('Todos os testes do modo celular offline passaram.');
