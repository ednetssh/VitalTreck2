import express from "express";
import { createServer as createViteServer } from "vite";
import Database from "better-sqlite3";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const JWT_SECRET = process.env.JWT_SECRET || "vitaltrack-secret-key-123";
const PORT = 3000;

const db = new Database("vitaltrack.db");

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
`);

async function startServer() {
  const app = express();
  app.use(express.json());

  // Auth Middleware
  const authenticateToken = (req: any, res: any, next: any) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];

    if (!token) return res.status(401).json({ error: "Unauthorized" });

    jwt.verify(token, JWT_SECRET, (err: any, user: any) => {
      if (err) return res.status(403).json({ error: "Forbidden" });
      req.user = user;
      next();
    });
  };

  // Auth Routes
  app.post("/api/register", async (req, res) => {
    const { name, email, password } = req.body;
    try {
      const hashedPassword = await bcrypt.hash(password, 10);
      const stmt = db.prepare("INSERT INTO users (name, email, password) VALUES (?, ?, ?)");
      const result = stmt.run(name, email, hashedPassword);
      const token = jwt.sign({ id: result.lastInsertRowid, email, name }, JWT_SECRET);
      res.json({ token, user: { id: result.lastInsertRowid, name, email } });
    } catch (error: any) {
      if (error.code === 'SQLITE_CONSTRAINT') {
        res.status(400).json({ error: "Email já cadastrado" });
      } else {
        res.status(500).json({ error: "Erro ao criar usuário" });
      }
    }
  });

  app.post("/api/login", async (req, res) => {
    const { email, password } = req.body;
    const user: any = db.prepare("SELECT * FROM users WHERE email = ?").get(email);

    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({ error: "Credenciais inválidas" });
    }

    const token = jwt.sign({ id: user.id, email: user.email, name: user.name }, JWT_SECRET);
    res.json({ token, user: { id: user.id, name: user.name, email: user.email } });
  });

  // Readings Routes
  app.get("/api/readings", authenticateToken, (req: any, res) => {
    const readings = db.prepare("SELECT * FROM readings WHERE user_id = ? ORDER BY timestamp DESC").all(req.user.id);
    res.json(readings);
  });

  app.post("/api/readings", authenticateToken, (req: any, res) => {
    const { id, systolic, diastolic, pulse, timestamp, notes } = req.body;
    try {
      const stmt = db.prepare("INSERT INTO readings (id, user_id, systolic, diastolic, pulse, timestamp, notes) VALUES (?, ?, ?, ?, ?, ?, ?)");
      stmt.run(id, req.user.id, systolic, diastolic, pulse, timestamp, notes || null);
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Erro ao salvar medição" });
    }
  });

  app.delete("/api/readings/:id", authenticateToken, (req: any, res) => {
    const { id } = req.params;
    const result = db.prepare("DELETE FROM readings WHERE id = ? AND user_id = ?").run(id, req.user.id);
    if (result.changes > 0) {
      res.json({ success: true });
    } else {
      res.status(404).json({ error: "Medição não encontrada" });
    }
  });

  // Medications Routes
  app.get("/api/medications", authenticateToken, (req: any, res) => {
    const meds = db.prepare("SELECT * FROM medications WHERE user_id = ?").all(req.user.id);
    // Map database snake_case to camelCase
    res.json(meds.map((m: any) => ({
      id: m.id,
      name: m.name,
      dosage: m.dosage,
      time: m.time,
      isActive: m.is_active === 1,
      lastTaken: m.last_taken
    })));
  });

  app.post("/api/medications", authenticateToken, (req: any, res) => {
    const { id, name, dosage, time, isActive } = req.body;
    try {
      const stmt = db.prepare("INSERT INTO medications (id, user_id, name, dosage, time, is_active) VALUES (?, ?, ?, ?, ?, ?)");
      stmt.run(id, req.user.id, name, dosage, time, isActive ? 1 : 0);
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Erro ao salvar medicamento" });
    }
  });

  app.put("/api/medications/:id", authenticateToken, (req: any, res) => {
    const { id } = req.params;
    const { name, dosage, time, isActive, lastTaken } = req.body;
    try {
      const stmt = db.prepare("UPDATE medications SET name = ?, dosage = ?, time = ?, is_active = ?, last_taken = ? WHERE id = ? AND user_id = ?");
      stmt.run(name, dosage, time, isActive ? 1 : 0, lastTaken || null, id, req.user.id);
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Erro ao atualizar medicamento" });
    }
  });

  app.delete("/api/medications/:id", authenticateToken, (req: any, res) => {
    const { id } = req.params;
    const result = db.prepare("DELETE FROM medications WHERE id = ? AND user_id = ?").run(id, req.user.id);
    if (result.changes > 0) {
      res.json({ success: true });
    } else {
      res.status(404).json({ error: "Medicamento não encontrado" });
    }
  });

  // BP Reminders Routes
  app.get("/api/bp-reminders", authenticateToken, (req: any, res) => {
    const reminders = db.prepare("SELECT * FROM bp_reminders WHERE user_id = ?").all(req.user.id);
    res.json(reminders.map((r: any) => ({
      id: r.id,
      time: r.time,
      isActive: r.is_active === 1,
      lastNotified: r.last_notified
    })));
  });

  app.post("/api/bp-reminders", authenticateToken, (req: any, res) => {
    const { id, time, isActive } = req.body;
    try {
      const stmt = db.prepare("INSERT INTO bp_reminders (id, user_id, time, is_active) VALUES (?, ?, ?, ?)");
      stmt.run(id, req.user.id, time, isActive ? 1 : 0);
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Erro ao salvar lembrete" });
    }
  });

  app.put("/api/bp-reminders/:id", authenticateToken, (req: any, res) => {
    const { id } = req.params;
    const { time, isActive, lastNotified } = req.body;
    try {
      const stmt = db.prepare("UPDATE bp_reminders SET time = ?, is_active = ?, last_notified = ? WHERE id = ? AND user_id = ?");
      stmt.run(time, isActive ? 1 : 0, lastNotified || null, id, req.user.id);
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Erro ao atualizar lembrete" });
    }
  });

  app.delete("/api/bp-reminders/:id", authenticateToken, (req: any, res) => {
    const { id } = req.params;
    const result = db.prepare("DELETE FROM bp_reminders WHERE id = ? AND user_id = ?").run(id, req.user.id);
    if (result.changes > 0) {
      res.json({ success: true });
    } else {
      res.status(404).json({ error: "Lembrete não encontrado" });
    }
  });

  // Weight Routes
  app.get("/api/weight", authenticateToken, (req: any, res) => {
    const readings = db.prepare("SELECT * FROM weight_readings WHERE user_id = ? ORDER BY timestamp DESC").all(req.user.id);
    res.json(readings);
  });

  app.post("/api/weight", authenticateToken, (req: any, res) => {
    const { id, weight, height, bmi, timestamp } = req.body;
    try {
      const stmt = db.prepare("INSERT INTO weight_readings (id, user_id, weight, height, bmi, timestamp) VALUES (?, ?, ?, ?, ?, ?)");
      stmt.run(id, req.user.id, weight, height, bmi, timestamp);
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Erro ao salvar peso" });
    }
  });

  app.delete("/api/weight/:id", authenticateToken, (req: any, res) => {
    const { id } = req.params;
    const result = db.prepare("DELETE FROM weight_readings WHERE id = ? AND user_id = ?").run(id, req.user.id);
    if (result.changes > 0) {
      res.json({ success: true });
    } else {
      res.status(404).json({ error: "Registro de peso não encontrado" });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.join(__dirname, "dist", "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
