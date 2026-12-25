import express from "express";
import { createServer as createViteServer } from "vite";
import Database from "better-sqlite3";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { GoogleGenAI, Type } from "@google/genai";
import { generateLocalInsight, generateLocalTips } from "./localAi.ts";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isProduction = process.env.NODE_ENV === "production";
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || "0.0.0.0";
const DATABASE_PATH = process.env.DATABASE_PATH || "vitaltrack.db";
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";
const TOKEN_TTL = "7d" as const;
const MIN_JWT_SECRET_LENGTH = 32;

function resolveJwtSecret(): string {
  const secret = process.env.JWT_SECRET?.trim();
  if (secret && secret.length >= MIN_JWT_SECRET_LENGTH) return secret;

  if (isProduction) {
    console.error(
      `JWT_SECRET ausente ou com menos de ${MIN_JWT_SECRET_LENGTH} caracteres. ` +
        "Defina um segredo forte no arquivo .env antes de iniciar em produção."
    );
    process.exit(1);
  }

  console.warn(
    "JWT_SECRET não definido (ou curto demais). Usando um segredo temporário de desenvolvimento; " +
      "as sessões serão encerradas quando o servidor reiniciar."
  );
  return crypto.randomBytes(48).toString("hex");
}

const JWT_SECRET = resolveJwtSecret();

const db = new Database(DATABASE_PATH);
db.pragma("foreign_keys = ON");
db.pragma("journal_mode = WAL");

// Initialize Database
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS readings (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    systolic INTEGER NOT NULL,
    diastolic INTEGER NOT NULL,
    pulse INTEGER NOT NULL,
    timestamp INTEGER NOT NULL,
    notes TEXT,
    FOREIGN KEY (user_id) REFERENCES users (id)
  );

  CREATE TABLE IF NOT EXISTS medications (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    dosage TEXT NOT NULL,
    time TEXT NOT NULL,
    is_active INTEGER DEFAULT 1,
    last_taken INTEGER,
    FOREIGN KEY (user_id) REFERENCES users (id)
  );

  CREATE TABLE IF NOT EXISTS bp_reminders (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    time TEXT NOT NULL,
    is_active INTEGER DEFAULT 1,
    last_notified INTEGER,
    FOREIGN KEY (user_id) REFERENCES users (id)
  );

  CREATE TABLE IF NOT EXISTS weight_readings (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    weight REAL NOT NULL,
    height REAL NOT NULL,
    bmi REAL NOT NULL,
    timestamp INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users (id)
  );

  CREATE INDEX IF NOT EXISTS idx_readings_user_time ON readings (user_id, timestamp);
  CREATE INDEX IF NOT EXISTS idx_weight_user_time ON weight_readings (user_id, timestamp);
  CREATE INDEX IF NOT EXISTS idx_medications_user ON medications (user_id);
  CREATE INDEX IF NOT EXISTS idx_bp_reminders_user ON bp_reminders (user_id);
`);

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isIntInRange = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;

const isNumberInRange = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;

const isValidId = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= 64;

const isValidTimestamp = (value: unknown): value is number =>
  typeof value === "number" &&
  Number.isFinite(value) &&
  value > 0 &&
  value <= Date.now() + 24 * 60 * 60 * 1000;

const cleanRequiredText = (value: unknown, maxLength: number, minLength = 1): string | null => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length < minLength || trimmed.length > maxLength) return null;
  return trimmed;
};

const cleanOptionalText = (value: unknown, maxLength: number): string | null | undefined => {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (trimmed.length > maxLength) return undefined;
  return trimmed.length > 0 ? trimmed : null;
};

const isUniqueViolation = (error: unknown): boolean => {
  const code = (error as { code?: string } | null)?.code;
  return typeof code === "string" && code.startsWith("SQLITE_CONSTRAINT");
};

const signToken = (user: { id: number; email: string; name: string }) =>
  jwt.sign(user, JWT_SECRET, { expiresIn: TOKEN_TTL });

/* -------------------------------------------------------------------------- */
/* IA (opcional): Google Gemini no servidor; sem chave, usa o modo local      */
/* -------------------------------------------------------------------------- */

let aiClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  if (!aiClient) aiClient = new GoogleGenAI({ apiKey });
  return aiClient;
}

const AI_COOLDOWN_MS = 4000;
const lastAiRequestByUser = new Map<number, number>();

function isOnAiCooldown(userId: number): boolean {
  const now = Date.now();
  const last = lastAiRequestByUser.get(userId) ?? 0;
  if (now - last < AI_COOLDOWN_MS) return true;
  lastAiRequestByUser.set(userId, now);
  return false;
}

async function startServer() {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "100kb" }));

  // Auth Middleware
  const authenticateToken = (req: any, res: any, next: any) => {
    const authHeader = req.headers["authorization"];
    const token =
      typeof authHeader === "string" && authHeader.startsWith("Bearer ")
        ? authHeader.slice(7).trim()
        : null;

    if (!token) return res.status(401).json({ error: "Sessão não informada. Entre novamente." });

    try {
      const payload = jwt.verify(token, JWT_SECRET);
      if (typeof payload === "string" || typeof (payload as any).id !== "number") {
        return res.status(401).json({ error: "Sessão inválida. Entre novamente." });
      }
      req.user = payload;
      next();
    } catch {
      return res.status(401).json({ error: "Sessão expirada ou inválida. Entre novamente." });
    }
  };

  /* ----------------------------- Auth Routes ------------------------------ */

  app.post("/api/register", async (req, res) => {
    if (!isRecord(req.body)) {
      return res.status(400).json({ error: "Dados de cadastro inválidos." });
    }

    const name = cleanRequiredText(req.body.name, 100, 2);
    const rawEmail = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = req.body.password;

    if (!name) return res.status(400).json({ error: "Informe seu nome completo." });
    if (!rawEmail || rawEmail.length > 254 || !EMAIL_PATTERN.test(rawEmail)) {
      return res.status(400).json({ error: "Informe um e-mail válido." });
    }
    if (typeof password !== "string" || password.length < 8 || password.length > 128) {
      return res.status(400).json({ error: "A senha deve ter entre 8 e 128 caracteres." });
    }

    try {
      const hashedPassword = await bcrypt.hash(password, 10);
      const stmt = db.prepare("INSERT INTO users (name, email, password) VALUES (?, ?, ?)");
      const result = stmt.run(name, rawEmail, hashedPassword);
      const user = { id: Number(result.lastInsertRowid), name, email: rawEmail };
      res.json({ token: signToken(user), user });
    } catch (error) {
      if (isUniqueViolation(error)) {
        return res.status(400).json({ error: "Este e-mail já está cadastrado." });
      }
      console.error("Erro ao cadastrar usuário:", error);
      res.status(500).json({ error: "Não foi possível criar a conta agora. Tente novamente." });
    }
  });

  app.post("/api/login", async (req, res) => {
    if (!isRecord(req.body)) {
      return res.status(400).json({ error: "Dados de acesso inválidos." });
    }

    const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = req.body.password;
    if (!email || typeof password !== "string" || password.length === 0) {
      return res.status(400).json({ error: "Informe e-mail e senha." });
    }

    try {
      const user: any = db
        .prepare("SELECT * FROM users WHERE lower(email) = ?")
        .get(email);
      const passwordMatches = user ? await bcrypt.compare(password, user.password) : false;

      if (!user || !passwordMatches) {
        return res.status(401).json({ error: "E-mail ou senha inválidos." });
      }

      const publicUser = { id: user.id, name: user.name, email: user.email };
      res.json({ token: signToken(publicUser), user: publicUser });
    } catch (error) {
      console.error("Erro ao entrar:", error);
      res.status(500).json({ error: "Não foi possível entrar agora. Tente novamente." });
    }
  });

  /* --------------------------- Readings Routes ---------------------------- */

  app.get("/api/readings", authenticateToken, (req: any, res) => {
    const readings = db
      .prepare(
        "SELECT id, systolic, diastolic, pulse, timestamp, notes FROM readings WHERE user_id = ? ORDER BY timestamp DESC"
      )
      .all(req.user.id);
    res.json(readings);
  });

  app.post("/api/readings", authenticateToken, (req: any, res) => {
    if (!isRecord(req.body)) {
      return res.status(400).json({ error: "Dados da medição inválidos." });
    }

    const { id, systolic, diastolic, pulse, timestamp } = req.body;

    if (!isValidId(id)) return res.status(400).json({ error: "Registro inválido." });
    if (!isIntInRange(systolic, 50, 300)) {
      return res.status(400).json({ error: "A pressão sistólica deve estar entre 50 e 300 mmHg." });
    }
    if (!isIntInRange(diastolic, 30, 200)) {
      return res.status(400).json({ error: "A pressão diastólica deve estar entre 30 e 200 mmHg." });
    }
    if (systolic <= diastolic) {
      return res.status(400).json({ error: "A pressão sistólica deve ser maior que a diastólica." });
    }
    if (!isIntInRange(pulse, 30, 250)) {
      return res.status(400).json({ error: "O pulso deve estar entre 30 e 250 batimentos por minuto." });
    }
    if (!isValidTimestamp(timestamp)) {
      return res.status(400).json({ error: "Data da medição inválida." });
    }

    const notes = cleanOptionalText(req.body.notes, 500);
    if (notes === undefined) {
      return res.status(400).json({ error: "As observações devem ter no máximo 500 caracteres." });
    }

    try {
      db.prepare(
        "INSERT INTO readings (id, user_id, systolic, diastolic, pulse, timestamp, notes) VALUES (?, ?, ?, ?, ?, ?, ?)"
      ).run(id, req.user.id, systolic, diastolic, pulse, timestamp, notes);
      res.json({ success: true });
    } catch (error) {
      if (isUniqueViolation(error)) {
        return res.status(409).json({ error: "Já existe uma medição com este identificador." });
      }
      console.error("Erro ao salvar medição:", error);
      res.status(500).json({ error: "Não foi possível salvar a medição." });
    }
  });

  app.delete("/api/readings/:id", authenticateToken, (req: any, res) => {
    const { id } = req.params;
    const result = db
      .prepare("DELETE FROM readings WHERE id = ? AND user_id = ?")
      .run(id, req.user.id);
    if (result.changes > 0) {
      res.json({ success: true });
    } else {
      res.status(404).json({ error: "Medição não encontrada." });
    }
  });

  /* -------------------------- Medications Routes -------------------------- */

  app.get("/api/medications", authenticateToken, (req: any, res) => {
    const meds: any[] = db
      .prepare("SELECT * FROM medications WHERE user_id = ? ORDER BY time ASC")
      .all(req.user.id);
    res.json(
      meds.map((m) => ({
        id: m.id,
        name: m.name,
        dosage: m.dosage,
        time: m.time,
        isActive: m.is_active === 1,
        lastTaken: m.last_taken ?? undefined,
      }))
    );
  });

  app.post("/api/medications", authenticateToken, (req: any, res) => {
    if (!isRecord(req.body)) {
      return res.status(400).json({ error: "Dados do medicamento inválidos." });
    }

    const { id, time } = req.body;
    const name = cleanRequiredText(req.body.name, 100);
    const dosage = cleanRequiredText(req.body.dosage, 80);
    const isActive = req.body.isActive === undefined ? true : req.body.isActive;

    if (!isValidId(id)) return res.status(400).json({ error: "Registro inválido." });
    if (!name) return res.status(400).json({ error: "Informe o nome do medicamento." });
    if (!dosage) return res.status(400).json({ error: "Informe a dosagem do medicamento." });
    if (typeof time !== "string" || !TIME_PATTERN.test(time)) {
      return res.status(400).json({ error: "Horário inválido. Use o formato HH:MM." });
    }
    if (typeof isActive !== "boolean") {
      return res.status(400).json({ error: "Situação do lembrete inválida." });
    }

    try {
      db.prepare(
        "INSERT INTO medications (id, user_id, name, dosage, time, is_active) VALUES (?, ?, ?, ?, ?, ?)"
      ).run(id, req.user.id, name, dosage, time, isActive ? 1 : 0);
      res.json({ success: true });
    } catch (error) {
      if (isUniqueViolation(error)) {
        return res.status(409).json({ error: "Já existe um medicamento com este identificador." });
      }
      console.error("Erro ao salvar medicamento:", error);
      res.status(500).json({ error: "Não foi possível salvar o medicamento." });
    }
  });

  app.put("/api/medications/:id", authenticateToken, (req: any, res) => {
    const { id } = req.params;
    if (!isRecord(req.body)) {
      return res.status(400).json({ error: "Dados do medicamento inválidos." });
    }

    const name = cleanRequiredText(req.body.name, 100);
    const dosage = cleanRequiredText(req.body.dosage, 80);
    const { time, isActive, lastTaken } = req.body;

    if (!name) return res.status(400).json({ error: "Informe o nome do medicamento." });
    if (!dosage) return res.status(400).json({ error: "Informe a dosagem do medicamento." });
    if (typeof time !== "string" || !TIME_PATTERN.test(time)) {
      return res.status(400).json({ error: "Horário inválido. Use o formato HH:MM." });
    }
    if (typeof isActive !== "boolean") {
      return res.status(400).json({ error: "Situação do lembrete inválida." });
    }
    if (lastTaken !== undefined && lastTaken !== null && !isValidTimestamp(lastTaken)) {
      return res.status(400).json({ error: "Data de uso inválida." });
    }

    try {
      const result = db
        .prepare(
          "UPDATE medications SET name = ?, dosage = ?, time = ?, is_active = ?, last_taken = ? WHERE id = ? AND user_id = ?"
        )
        .run(name, dosage, time, isActive ? 1 : 0, lastTaken ?? null, id, req.user.id);
      if (result.changes === 0) {
        return res.status(404).json({ error: "Medicamento não encontrado." });
      }
      res.json({ success: true });
    } catch (error) {
      console.error("Erro ao atualizar medicamento:", error);
      res.status(500).json({ error: "Não foi possível atualizar o medicamento." });
    }
  });

  app.delete("/api/medications/:id", authenticateToken, (req: any, res) => {
    const { id } = req.params;
    const result = db
      .prepare("DELETE FROM medications WHERE id = ? AND user_id = ?")
      .run(id, req.user.id);
    if (result.changes > 0) {
      res.json({ success: true });
    } else {
      res.status(404).json({ error: "Medicamento não encontrado." });
    }
  });

  /* ------------------------- BP Reminders Routes -------------------------- */

  app.get("/api/bp-reminders", authenticateToken, (req: any, res) => {
    const reminders: any[] = db
      .prepare("SELECT * FROM bp_reminders WHERE user_id = ? ORDER BY time ASC")
      .all(req.user.id);
    res.json(
      reminders.map((r) => ({
        id: r.id,
        time: r.time,
        isActive: r.is_active === 1,
        lastNotified: r.last_notified ?? undefined,
      }))
    );
  });

  app.post("/api/bp-reminders", authenticateToken, (req: any, res) => {
    if (!isRecord(req.body)) {
      return res.status(400).json({ error: "Dados do lembrete inválidos." });
    }

    const { id, time } = req.body;
    const isActive = req.body.isActive === undefined ? true : req.body.isActive;

    if (!isValidId(id)) return res.status(400).json({ error: "Registro inválido." });
    if (typeof time !== "string" || !TIME_PATTERN.test(time)) {
      return res.status(400).json({ error: "Horário inválido. Use o formato HH:MM." });
    }
    if (typeof isActive !== "boolean") {
      return res.status(400).json({ error: "Situação do lembrete inválida." });
    }

    try {
      db.prepare(
        "INSERT INTO bp_reminders (id, user_id, time, is_active) VALUES (?, ?, ?, ?)"
      ).run(id, req.user.id, time, isActive ? 1 : 0);
      res.json({ success: true });
    } catch (error) {
      if (isUniqueViolation(error)) {
        return res.status(409).json({ error: "Já existe um lembrete com este identificador." });
      }
      console.error("Erro ao salvar lembrete:", error);
      res.status(500).json({ error: "Não foi possível salvar o lembrete." });
    }
  });

  app.put("/api/bp-reminders/:id", authenticateToken, (req: any, res) => {
    const { id } = req.params;
    if (!isRecord(req.body)) {
      return res.status(400).json({ error: "Dados do lembrete inválidos." });
    }

    const { time, isActive, lastNotified } = req.body;

    if (typeof time !== "string" || !TIME_PATTERN.test(time)) {
      return res.status(400).json({ error: "Horário inválido. Use o formato HH:MM." });
    }
    if (typeof isActive !== "boolean") {
      return res.status(400).json({ error: "Situação do lembrete inválida." });
    }
    if (lastNotified !== undefined && lastNotified !== null && !isValidTimestamp(lastNotified)) {
      return res.status(400).json({ error: "Data de notificação inválida." });
    }

    try {
      const result = db
        .prepare(
          "UPDATE bp_reminders SET time = ?, is_active = ?, last_notified = ? WHERE id = ? AND user_id = ?"
        )
        .run(time, isActive ? 1 : 0, lastNotified ?? null, id, req.user.id);
      if (result.changes === 0) {
        return res.status(404).json({ error: "Lembrete não encontrado." });
      }
      res.json({ success: true });
    } catch (error) {
      console.error("Erro ao atualizar lembrete:", error);
      res.status(500).json({ error: "Não foi possível atualizar o lembrete." });
    }
  });

  app.delete("/api/bp-reminders/:id", authenticateToken, (req: any, res) => {
    const { id } = req.params;
    const result = db
      .prepare("DELETE FROM bp_reminders WHERE id = ? AND user_id = ?")
      .run(id, req.user.id);
    if (result.changes > 0) {
      res.json({ success: true });
    } else {
      res.status(404).json({ error: "Lembrete não encontrado." });
    }
  });

  /* ---------------------------- Weight Routes ----------------------------- */

  app.get("/api/weight", authenticateToken, (req: any, res) => {
    const readings: any[] = db
      .prepare(
        "SELECT id, weight, height, bmi, timestamp FROM weight_readings WHERE user_id = ? ORDER BY timestamp DESC"
      )
      .all(req.user.id);
    res.json(readings);
  });

  app.post("/api/weight", authenticateToken, (req: any, res) => {
    if (!isRecord(req.body)) {
      return res.status(400).json({ error: "Dados do registro de peso inválidos." });
    }

    const { id, weight, height, timestamp } = req.body;

    if (!isValidId(id)) return res.status(400).json({ error: "Registro inválido." });
    if (!isNumberInRange(weight, 20, 500)) {
      return res.status(400).json({ error: "O peso deve estar entre 20 e 500 kg." });
    }
    if (!isNumberInRange(height, 50, 250)) {
      return res.status(400).json({ error: "A altura deve estar entre 50 e 250 cm." });
    }
    if (!isValidTimestamp(timestamp)) {
      return res.status(400).json({ error: "Data do registro inválida." });
    }

    // O IMC é sempre calculado no servidor a partir do peso e da altura.
    const heightInMeters = height / 100;
    const bmi = Math.round((weight / (heightInMeters * heightInMeters)) * 10) / 10;

    try {
      db.prepare(
        "INSERT INTO weight_readings (id, user_id, weight, height, bmi, timestamp) VALUES (?, ?, ?, ?, ?, ?)"
      ).run(id, req.user.id, weight, height, bmi, timestamp);
      res.json({ success: true, bmi });
    } catch (error) {
      if (isUniqueViolation(error)) {
        return res.status(409).json({ error: "Já existe um registro de peso com este identificador." });
      }
      console.error("Erro ao salvar peso:", error);
      res.status(500).json({ error: "Não foi possível salvar o registro de peso." });
    }
  });

  app.delete("/api/weight/:id", authenticateToken, (req: any, res) => {
    const { id } = req.params;
    const result = db
      .prepare("DELETE FROM weight_readings WHERE id = ? AND user_id = ?")
      .run(id, req.user.id);
    if (result.changes > 0) {
      res.json({ success: true });
    } else {
      res.status(404).json({ error: "Registro de peso não encontrado." });
    }
  });

  /* ----------------------------- AI Routes -------------------------------- */

  app.post("/api/ai/insight", authenticateToken, async (req: any, res) => {
    try {
      const readings: any[] = db
        .prepare(
          "SELECT systolic, diastolic, pulse, timestamp FROM readings WHERE user_id = ? ORDER BY timestamp DESC LIMIT 10"
        )
        .all(req.user.id);

      if (readings.length === 0) {
        return res.status(400).json({ error: "Registre pelo menos uma medição antes de gerar o insight." });
      }

      const ai = getAiClient();
      if (ai) {
        if (isOnAiCooldown(req.user.id)) {
          return res.status(429).json({ error: "Calma um pouco: aguarde alguns segundos antes de gerar outra análise." });
        }

        try {
          const dataSummary = readings
            .slice()
            .reverse()
            .map(
              (r) =>
                `Data: ${new Date(r.timestamp).toLocaleString("pt-BR")}, Pressão: ${r.systolic}/${r.diastolic} mmHg, Pulso: ${r.pulse} bpm`
            )
            .join("\n");

          const response = await ai.models.generateContent({
            model: GEMINI_MODEL,
            contents:
              "Analise estes dados de pressão arterial e forneça um resumo amigável e conselhos de saúde em português do Brasil. " +
              "Seja breve, encorajador e lembre que você é uma IA e não substitui um médico.\n\nDados recentes:\n" +
              dataSummary,
            config: {
              systemInstruction:
                "Você é um assistente de saúde especializado em monitoramento de pressão arterial. Seu tom é profissional, empático e informativo. Nunca prescreva ou altere doses de medicamentos.",
            },
          });

          const text = response.text?.trim();
          if (text) return res.json({ text, source: "gemini" });
          console.warn("Gemini retornou resposta vazia; usando a análise local.");
        } catch (error) {
          console.error("Erro no Gemini (insight); usando a análise local:", error);
        }
      }

      res.json({ text: generateLocalInsight(readings), source: "local" });
    } catch (error) {
      console.error("Erro ao gerar insight:", error);
      res.status(500).json({ error: "Não foi possível gerar o insight agora. Tente novamente em instantes." });
    }
  });

  app.post("/api/ai/tips", authenticateToken, async (req: any, res) => {
    try {
      const readings: any[] = db
        .prepare(
          "SELECT systolic, diastolic, pulse, timestamp FROM readings WHERE user_id = ? ORDER BY timestamp DESC LIMIT 10"
        )
        .all(req.user.id);

      const latestWeight: any = db
        .prepare("SELECT bmi FROM weight_readings WHERE user_id = ? ORDER BY timestamp DESC LIMIT 1")
        .get(req.user.id);
      const activeMedications: any = db
        .prepare("SELECT COUNT(*) AS total FROM medications WHERE user_id = ? AND is_active = 1")
        .get(req.user.id);

      const localTips = () =>
        generateLocalTips(readings, {
          bmi: latestWeight?.bmi ?? null,
          hasActiveMedication: Number(activeMedications?.total ?? 0) > 0,
          seed: readings.length + new Date().getDate(),
        });

      const ai = getAiClient();
      if (ai) {
        if (isOnAiCooldown(req.user.id)) {
          return res.status(429).json({ error: "Calma um pouco: aguarde alguns segundos antes de gerar novas dicas." });
        }

        try {
          const dataSummary = readings.length
            ? readings
                .slice(0, 5)
                .map((r) => `Pressão: ${r.systolic}/${r.diastolic} mmHg, Pulso: ${r.pulse} bpm`)
                .join("; ")
            : "Nenhuma medição registrada ainda.";

          const response = await ai.models.generateContent({
            model: GEMINI_MODEL,
            contents:
              `Com base nestes dados de pressão arterial: ${dataSummary}, gere 5 dicas de saúde personalizadas e práticas em português do Brasil. ` +
              "Divida as dicas em categorias como Alimentação, Exercícios, Sono, Estresse e Geral. " +
              "Retorne em formato JSON, sem prescrever medicamentos.",
            config: {
              systemInstruction:
                "Você é um consultor de saúde proativo. Suas dicas são baseadas em evidências, práticas e motivadoras. Nunca prescreva ou altere doses de medicamentos.",
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    content: { type: Type.STRING },
                    category: {
                      type: Type.STRING,
                      description: "Alimentação, Exercícios, Sono, Estresse ou Geral",
                    },
                  },
                  required: ["title", "content", "category"],
                },
              },
            },
          });

          let parsed: unknown;
          try {
            parsed = JSON.parse(response.text || "[]");
          } catch {
            throw new Error("A resposta da IA não veio em JSON válido.");
          }
          if (!Array.isArray(parsed)) throw new Error("Formato inesperado na resposta da IA.");

          const tips = parsed
            .filter((item): item is Record<string, unknown> => isRecord(item))
            .map((item) => ({
              title: String(item.title ?? "").trim().slice(0, 120),
              content: String(item.content ?? "").trim().slice(0, 600),
              category: String(item.category ?? "Geral").trim().slice(0, 40) || "Geral",
            }))
            .filter((tip) => tip.title.length > 0 && tip.content.length > 0)
            .slice(0, 5);

          if (tips.length > 0) return res.json({ tips, source: "gemini" });
          console.warn("Gemini não retornou dicas; usando o modo local.");
        } catch (error) {
          console.error("Erro no Gemini (dicas); usando o modo local:", error);
        }
      }

      res.json({ tips: localTips(), source: "local" });
    } catch (error) {
      console.error("Erro ao gerar dicas:", error);
      res.status(500).json({ error: "Não foi possível gerar as dicas agora. Tente novamente em instantes." });
    }
  });

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Recurso não encontrado." });
  });

  /* ------------------------------ Frontend -------------------------------- */

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, "dist");
    if (!fs.existsSync(path.join(distPath, "index.html"))) {
      console.error("Pasta dist não encontrada. Rode `npm run build` antes de iniciar em produção.");
      process.exit(1);
    }
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  // Handler de erros (inclusive JSON malformado enviado pelo cliente)
  app.use((err: any, _req: any, res: any, _next: any) => {
    if (err?.type === "entity.parse.failed") {
      return res.status(400).json({ error: "Dados enviados em formato inválido." });
    }
    if (err?.type === "entity.too.large") {
      return res.status(413).json({ error: "Dados enviados são grandes demais." });
    }
    console.error("Erro inesperado:", err);
    res.status(500).json({ error: "Erro interno do servidor." });
  });

  app.listen(PORT, HOST, () => {
    console.log(`VitalTrack rodando em http://${HOST === "0.0.0.0" ? "localhost" : HOST}:${PORT}`);
    console.log(
      process.env.GEMINI_API_KEY?.trim()
        ? `VitalIA: Google Gemini (${GEMINI_MODEL})`
        : "VitalIA: análise local (funciona sem chave de API)"
    );
  });
}

startServer().catch((error) => {
  console.error("Falha ao iniciar o servidor:", error);
  process.exit(1);
});
