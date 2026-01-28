const express = require("express");
const cors = require("cors");
const { randomUUID } = require("crypto");
const path = require("path");

const app = express();
app.use(cors());
app.use(express.json());

// static wav demo
app.use("/static", express.static(path.join(__dirname, "public")));

// In-memory store
const sessions = new Map();

function getSession(sessionId) {
  if (!sessions.has(sessionId)) sessions.set(sessionId, { turns: [] });
  return sessions.get(sessionId);
}

function nowIso() {
  return new Date().toISOString();
}

function makeTurn({ sessionId, clientTurnId, physioText, toggles, createdAt }) {
  return {
    turnId: randomUUID(),
    clientTurnId: clientTurnId ?? null,
    sessionId,
    createdAt: createdAt ?? nowIso(),
    physioText,
    toggles: toggles ?? {},

    llm: { status: "running", text: null, error: null },
    tts: { status: "pending", wavUrl: null, error: null },

    meta: {},
  };
}

// Create turn (idempotente por clientTurnId)
app.post("/api/turns", (req, res) => {
  const { sessionId, physioText, toggles, clientTurnId, timestamp } = req.body ?? {};

  if (!sessionId || !physioText || !clientTurnId || !timestamp) {
    return res.status(400).send("Missing required fields");
  }

  const session = getSession(sessionId);

  const existing = session.turns.find((t) => t.clientTurnId === clientTurnId);
  if (existing) return res.json({ turn: existing });

  const turn = makeTurn({
    sessionId,
    clientTurnId,
    physioText,
    toggles,
    createdAt: timestamp,
  });

  session.turns.push(turn);

  // Simulación LLM -> TTS
  const llmStart = Date.now();
  setTimeout(() => {
    const stillThere = session.turns.find((t) => t.turnId === turn.turnId);
    if (!stillThere) return;

    stillThere.llm = {
      status: "ready",
      text: `Respuesta demo LLM para: "${physioText}"`,
      error: null,
    };
    stillThere.meta.llmMs = Date.now() - llmStart;

    stillThere.tts = { status: "running", wavUrl: null, error: null };
    const ttsStart = Date.now();

    setTimeout(() => {
      const stillThere2 = session.turns.find((t) => t.turnId === turn.turnId);
      if (!stillThere2) return;

      stillThere2.tts = {
        status: "ready",
        wavUrl: "http://localhost:3001/static/default.wav",
        error: null,
      };
      stillThere2.meta.ttsMs = Date.now() - ttsStart;
    }, 1200);
  }, 1200);

  return res.json({ turn });
});

app.get("/api/sessions/:sessionId/turns", (req, res) => {
  const session = getSession(req.params.sessionId);
  res.json(session.turns);
});

app.delete("/api/sessions/:sessionId/turns", (req, res) => {
  const session = getSession(req.params.sessionId);
  session.turns = [];
  res.status(204).send();
});

app.delete("/api/sessions/:sessionId/turns/:turnId", (req, res) => {
  const session = getSession(req.params.sessionId);
  const before = session.turns.length;
  session.turns = session.turns.filter((t) => t.turnId !== req.params.turnId);
  if (before === session.turns.length) return res.status(404).send("Not found");
  res.json({ ok: true });
});

app.get("/health", (_req, res) => res.json({ ok: true }));

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`Demo API listening on http://localhost:${PORT}`);
});
