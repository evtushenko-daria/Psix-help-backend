// ЛР 2: базовый сервер и /health.
import "dotenv/config";
import { randomUUID } from "node:crypto";
import cors from "cors";
import express from "express";
import jwt from "jsonwebtoken";
import type { Request, Response, NextFunction } from "express";

const PORT = Number(process.env.PORT) || 3001;
const JWT_SECRET = process.env.JWT_SECRET || "dev-secret";
const AUTH_USER = process.env.AUTH_USER || "demo";
const AUTH_PASS = process.env.AUTH_PASS || "demo123";
const DEEPSEEK_KEY =
  process.env.DEEPSEEKKEY ||
  process.env.DEEPSEEK_API_KEY ||
  "sk-5e6d78ca088b492da72f92d594233629";
const DEEPSEEK_BASE = "https://api.deepseek.com";

// ЛР 4: хранение записей в памяти.
type Mood = { id: string; text: string; createdAt: number };
const moods: Mood[] = [];

const app = express();
app.use(cors({ origin: true }));
app.use(express.json());

app.get("/health", (_req, res) => {
  res.type("text/plain").send("OK");
});

// ЛР 5: логин и выдача токена.
app.post("/login", (req, res) => {
  const { username, password } = req.body ?? {};
  if (username !== AUTH_USER || password !== AUTH_PASS) {
    return res.status(401).json({ error: "Неверный логин или пароль" });
  }
  const token = jwt.sign({ sub: username }, JWT_SECRET, { expiresIn: "7d" });
  res.json({ token });
});

// ЛР 6: middleware проверки JWT.
function auth(req: Request, res: Response, next: NextFunction) {
  const h = req.headers.authorization;
  const token = h?.startsWith("Bearer ") ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: "Требуется авторизация" });
  try {
    jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: "Недействительный токен" });
  }
}

app.get("/api/moods", auth, (_req, res) => {
  res.json(moods);
});

app.post("/api/moods", auth, (req, res) => {
  const text = String(req.body?.text ?? "").trim();
  if (!text) return res.status(400).json({ error: "Текст не может быть пустым" });
  const m: Mood = { id: randomUUID(), text, createdAt: Date.now() };
  moods.unshift(m);
  res.status(201).json(m);
});

app.delete("/api/moods/:id", auth, (req, res) => {
  const i = moods.findIndex((m) => m.id === req.params.id);
  if (i === -1) return res.status(404).json({ error: "Не найдено" });
  moods.splice(i, 1);
  res.status(204).send();
});

// ЛР 6 + ИИ: защищённый эндпоинт совета DeepSeek.
app.post("/api/moods/:id/advice", auth, async (req, res) => {
  const mood = moods.find((m) => m.id === req.params.id);
  if (!mood) return res.status(404).json({ error: "Не найдено" });
  if (!DEEPSEEK_KEY) return res.status(500).json({ error: "DEEPSEEK_API_KEY не задан" });

  const r = await fetch(`${DEEPSEEK_BASE}/v1/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${DEEPSEEK_KEY}`,
    },
    body: JSON.stringify({
      model: "deepseek-chat",
      messages: [
        {
          role: "system",
          content:
            "Ты поддерживающий психолог-коуч. Ответь кратко (2–4 предложения), по-русски, без медицинских диагнозов.",
        },
        { role: "user", content: `Запись настроения пользователя: «${mood.text}». Дай мягкий совет.` },
      ],
      max_tokens: 300,
    }),
  });

  if (!r.ok) {
    const err = await r.text();
    return res.status(502).json({ error: "Ошибка DeepSeek", detail: err.slice(0, 200) });
  }
  const data = (await r.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const advice = data.choices?.[0]?.message?.content?.trim() || "Нет ответа";
  res.json({ advice });
});

app.listen(PORT, () => console.log(`Server http://localhost:${PORT}`));
