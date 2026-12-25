import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import jwt from "jsonwebtoken";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = 3987;
const baseUrl = `http://127.0.0.1:${port}`;
const dataDir = mkdtempSync(path.join(tmpdir(), "vitaltrack-test-"));
const tsxCli = path.join(root, "node_modules", "tsx", "dist", "cli.mjs");
const hasBuild = existsSync(path.join(root, "dist", "index.html"));

const env = {
  ...process.env,
  PORT: String(port),
  HOST: "127.0.0.1",
  DATABASE_PATH: path.join(dataDir, "test.db"),
  JWT_SECRET: crypto.randomBytes(48).toString("hex"),
  GEMINI_API_KEY: "",
  NODE_ENV: hasBuild ? "production" : "development",
};

let logs = "";
const server = spawn(process.execPath, [tsxCli, "server.ts"], {
  cwd: root,
  env,
  stdio: ["ignore", "pipe", "pipe"],
});
server.stdout.on("data", (chunk) => (logs += chunk.toString()));
server.stderr.on("data", (chunk) => (logs += chunk.toString()));

async function api(pathname, { method = "GET", token, body, rawBody } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined || rawBody !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(baseUrl + pathname, {
    method,
    headers,
    body: rawBody !== undefined ? rawBody : body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data, text };
}

async function waitForServer() {
  const deadline = Date.now() + 45000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`O servidor encerrou antes de responder.\n${logs}`);
    try {
      const res = await fetch(`${baseUrl}/api/readings`);
      if (res.status === 401) return;
    } catch {
      // Ainda subindo.
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error(`O servidor não respondeu em 45 segundos.\n${logs}`);
}

const readingId = crypto.randomUUID();
const weightId = crypto.randomUUID();
const medId = crypto.randomUUID();
const reminderId = crypto.randomUUID();

async function run() {
  await waitForServer();

  if (hasBuild) {
    const home = await api("/");
    assert.equal(home.status, 200);
    assert.match(home.text, /VitalTrack/);
  }

  // Acesso sem token é bloqueado
  assert.equal((await api("/api/readings")).status, 401);

  // Token forjado com o antigo segredo padrão do código deve ser recusado
  const forged = jwt.sign({ id: 1, email: "x@x.com", name: "Invasor" }, "vitaltrack-secret-key-123");
  assert.equal((await api("/api/readings", { token: forged })).status, 401);

  // Cadastro: validações
  assert.equal((await api("/api/register", { method: "POST", body: { name: "Ana", email: "ana@example.com", password: "123" } })).status, 400);
  assert.equal((await api("/api/register", { method: "POST", body: { name: "Ana", email: "email-invalido", password: "senha-forte-123" } })).status, 400);

  const ana = await api("/api/register", {
    method: "POST",
    body: { name: "Ana Silva", email: "Ana@Example.com", password: "senha-forte-123" },
  });
  assert.equal(ana.status, 200);
  assert.equal(ana.data.user.email, "ana@example.com");
  const anaToken = ana.data.token;

  // E-mail duplicado (sem diferenciar maiúsculas)
  assert.equal((await api("/api/register", { method: "POST", body: { name: "Outra Ana", email: "ANA@example.com", password: "senha-forte-123" } })).status, 400);

  // Login
  assert.equal((await api("/api/login", { method: "POST", body: { email: "ana@example.com", password: "errada-123" } })).status, 401);
  const login = await api("/api/login", { method: "POST", body: { email: "ANA@example.com", password: "senha-forte-123" } });
  assert.equal(login.status, 200);
  assert.ok(login.data.token);

  // Medições: entradas inválidas são rejeitadas
  const now = Date.now();
  const badReading = { id: readingId, systolic: 120, diastolic: 80, pulse: 72, timestamp: now };
  assert.equal((await api("/api/readings", { method: "POST", token: anaToken, body: { ...badReading, systolic: 999 } })).status, 400);
  assert.equal((await api("/api/readings", { method: "POST", token: anaToken, body: { ...badReading, systolic: 70, diastolic: 90 } })).status, 400);
  assert.equal((await api("/api/readings", { method: "POST", token: anaToken, body: { ...badReading, pulse: 0 } })).status, 400);
  assert.equal((await api("/api/readings", { method: "POST", token: anaToken, body: { ...badReading, timestamp: now + 10 * 24 * 3600 * 1000 } })).status, 400);

  const okReading = await api("/api/readings", {
    method: "POST",
    token: anaToken,
    body: { ...badReading, systolic: 150, diastolic: 95, notes: "  Após café  " },
  });
  assert.equal(okReading.status, 200);

  const readings = await api("/api/readings", { token: anaToken });
  assert.equal(readings.status, 200);
  assert.equal(readings.data.length, 1);
  assert.equal(readings.data[0].notes, "Após café");
  assert.equal(readings.data[0].user_id, undefined);

  // Peso e IMC: servidor ignora IMC enviado pelo cliente e calcula o correto
  assert.equal((await api("/api/weight", { method: "POST", token: anaToken, body: { id: weightId, weight: 70, height: 0, bmi: 999, timestamp: now } })).status, 400);
  assert.equal((await api("/api/weight", { method: "POST", token: anaToken, body: { id: weightId, weight: -5, height: 175, bmi: 999, timestamp: now } })).status, 400);
  const okWeight = await api("/api/weight", { method: "POST", token: anaToken, body: { id: weightId, weight: 70, height: 175, bmi: 999, timestamp: now } });
  assert.equal(okWeight.status, 200);
  assert.equal(okWeight.data.bmi, 22.9);
  const weights = await api("/api/weight", { token: anaToken });
  assert.equal(weights.data.length, 1);
  assert.equal(weights.data[0].bmi, 22.9);

  // Medicamentos
  assert.equal((await api("/api/medications", { method: "POST", token: anaToken, body: { id: medId, name: "Losartana", dosage: "50mg", time: "25:99", isActive: true } })).status, 400);
  assert.equal((await api("/api/medications", { method: "POST", token: anaToken, body: { id: medId, name: "   ", dosage: "50mg", time: "08:00", isActive: true } })).status, 400);
  assert.equal((await api("/api/medications", { method: "POST", token: anaToken, body: { id: medId, name: "Losartana", dosage: "50mg", time: "08:00", isActive: true } })).status, 200);
  const meds = await api("/api/medications", { token: anaToken });
  assert.equal(meds.data.length, 1);
  assert.equal(meds.data[0].isActive, true);
  assert.equal((await api(`/api/medications/${medId}`, { method: "PUT", token: anaToken, body: { ...meds.data[0], lastTaken: now } })).status, 200);
  const medsAfter = await api("/api/medications", { token: anaToken });
  assert.equal(medsAfter.data[0].lastTaken, now);
  assert.equal(medsAfter.data[0].isActive, true);

  // Lembretes de pressão
  assert.equal((await api("/api/bp-reminders", { method: "POST", token: anaToken, body: { id: reminderId, time: "aleatorio", isActive: true } })).status, 400);
  assert.equal((await api("/api/bp-reminders", { method: "POST", token: anaToken, body: { id: reminderId, time: "07:30", isActive: true } })).status, 200);
  assert.equal((await api(`/api/bp-reminders/${reminderId}`, { method: "PUT", token: anaToken, body: { time: "07:45", isActive: false } })).status, 200);
  const reminders = await api("/api/bp-reminders", { token: anaToken });
  assert.equal(reminders.data[0].time, "07:45");
  assert.equal(reminders.data[0].isActive, false);

  // JSON malformado
  assert.equal((await api("/api/readings", { method: "POST", token: anaToken, rawBody: "{quebrado" })).status, 400);

  // IA: sem chave configurada, a análise local assume e funciona normalmente
  assert.equal((await api("/api/ai/insight", { method: "POST" })).status, 401);
  assert.equal((await api("/api/ai/tips", { method: "POST" })).status, 401);

  const insight = await api("/api/ai/insight", { method: "POST", token: anaToken });
  assert.equal(insight.status, 200);
  assert.equal(insight.data.source, "local");
  assert.match(insight.data.text, /150\/95 mmHg/);
  assert.match(insight.data.text, /hipertensão estágio 2/i);
  assert.match(insight.data.text, /não substitui uma consulta médica/i);

  const tips = await api("/api/ai/tips", { method: "POST", token: anaToken });
  assert.equal(tips.status, 200);
  assert.equal(tips.data.source, "local");
  assert.equal(tips.data.tips.length, 5);
  assert.deepEqual(
    tips.data.tips.map((tip) => tip.category),
    ["Alimentação", "Exercícios", "Sono", "Estresse", "Geral"]
  );
  for (const tip of tips.data.tips) {
    assert.ok(tip.title.length > 0 && tip.content.length > 0 && tip.content.length <= 600);
  }
  assert.match(tips.data.tips[4].title, /consulta/i);

  // Isolamento entre usuários
  const bob = await api("/api/register", { method: "POST", body: { name: "Bob Souza", email: "bob@example.com", password: "outra-senha-123" } });
  assert.equal(bob.status, 200);
  const bobToken = bob.data.token;
  assert.equal((await api("/api/readings", { token: bobToken })).data.length, 0);
  assert.equal((await api("/api/weight", { token: bobToken })).data.length, 0);
  assert.equal((await api("/api/medications", { token: bobToken })).data.length, 0);
  assert.equal((await api("/api/bp-reminders", { token: bobToken })).data.length, 0);
  assert.equal((await api(`/api/readings/${readingId}`, { method: "DELETE", token: bobToken })).status, 404);
  assert.equal((await api(`/api/weight/${weightId}`, { method: "DELETE", token: bobToken })).status, 404);
  assert.equal((await api(`/api/medications/${medId}`, { method: "PUT", token: bobToken, body: { name: "Hack", dosage: "1", time: "08:00", isActive: true } })).status, 404);
  assert.equal((await api("/api/readings", { token: anaToken })).data.length, 1);

  // Exclusões funcionam para o dono
  assert.equal((await api(`/api/readings/${readingId}`, { method: "DELETE", token: anaToken })).status, 200);
  assert.equal((await api(`/api/readings/${readingId}`, { method: "DELETE", token: anaToken })).status, 404);
  assert.equal((await api(`/api/weight/${weightId}`, { method: "DELETE", token: anaToken })).status, 200);
  assert.equal((await api(`/api/medications/${medId}`, { method: "DELETE", token: anaToken })).status, 200);
  assert.equal((await api(`/api/bp-reminders/${reminderId}`, { method: "DELETE", token: anaToken })).status, 200);

  // IA para quem ainda não tem medições: dicas genéricas e insight pede uma medição
  assert.equal((await api("/api/ai/insight", { method: "POST", token: bobToken })).status, 400);
  const bobTips = await api("/api/ai/tips", { method: "POST", token: bobToken });
  assert.equal(bobTips.status, 200);
  assert.equal(bobTips.data.source, "local");
  assert.equal(bobTips.data.tips.length, 5);
  assert.equal(bobTips.data.tips[4].title, "Comece registrando suas medições");

  // Com várias medições: o resumo calcula média e tendência
  const bobHistory = [
    { systolic: 150, diastolic: 95, pulse: 84, timestamp: now - 6 * 86400000 },
    { systolic: 146, diastolic: 93, pulse: 82, timestamp: now - 5 * 86400000 },
    { systolic: 148, diastolic: 94, pulse: 83, timestamp: now - 4 * 86400000 },
    { systolic: 132, diastolic: 84, pulse: 76, timestamp: now - 3 * 86400000 },
    { systolic: 128, diastolic: 82, pulse: 74, timestamp: now - 2 * 86400000 },
    { systolic: 130, diastolic: 83, pulse: 75, timestamp: now - 86400000 },
  ];
  const bobReadingIds = [];
  for (const reading of bobHistory) {
    const id = crypto.randomUUID();
    bobReadingIds.push(id);
    assert.equal(
      (await api("/api/readings", { method: "POST", token: bobToken, body: { id, ...reading } })).status,
      200
    );
  }
  const historyInsight = await api("/api/ai/insight", { method: "POST", token: bobToken });
  assert.equal(historyInsight.status, 200);
  assert.match(historyInsight.data.text, /média desse período ficou em 139\/89 mmHg/i);
  assert.match(historyInsight.data.text, /tendência recente é de queda/i);
  assert.match(historyInsight.data.text, /caiu 18 mmHg na sistólica e caiu 11 mmHg na diastólica/i);
  for (const id of bobReadingIds) {
    assert.equal((await api(`/api/readings/${id}`, { method: "DELETE", token: bobToken })).status, 200);
  }

  // Leitura em faixa de crise: resumo e dica priorizam atendimento médico
  const crisisId = crypto.randomUUID();
  const crisisReading = await api("/api/readings", {
    method: "POST",
    token: bobToken,
    body: { id: crisisId, systolic: 185, diastolic: 120, pulse: 92, timestamp: now },
  });
  assert.equal(crisisReading.status, 200);
  const crisisInsight = await api("/api/ai/insight", { method: "POST", token: bobToken });
  assert.equal(crisisInsight.status, 200);
  assert.equal(crisisInsight.data.source, "local");
  assert.match(crisisInsight.data.text, /crise hipertensiva/i);
  assert.match(crisisInsight.data.text, /atendimento médico agora/i);
  const crisisTips = await api("/api/ai/tips", { method: "POST", token: bobToken });
  assert.equal(crisisTips.status, 200);
  assert.equal(crisisTips.data.tips[4].title, "Procure atendimento agora");
  assert.equal((await api(`/api/readings/${crisisId}`, { method: "DELETE", token: bobToken })).status, 200);

  console.log("Todos os testes de API passaram.");
}

let exitCode = 0;
try {
  await run();
} catch (error) {
  exitCode = 1;
  console.error("Falha no teste:", error);
  console.error("--- Registros do servidor ---\n" + logs);
} finally {
  server.kill();
  await new Promise((resolve) => setTimeout(resolve, 500));
  rmSync(dataDir, { recursive: true, force: true });
}
process.exit(exitCode);
