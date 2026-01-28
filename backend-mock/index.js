const express = require("express");
const cors = require("cors");

const app = express();
app.use(cors());
app.use(express.json());

// memoria simple para demo
const turnsBySession = new Map(); // sessionId -> [turns]
const turnsById = new Map();      // turnId -> turn

function uid() {
  return Math.random().toString(16).slice(2) + Date.now().toString(16);
}

app.get("/health", (req, res) => res.json({ ok: true }));

app.get("/api/sessions/:sessionId/turns", (req, res) => {
  const { sessionId } = req.params;
  res.json(turnsBySession.get(sessionId) ?? []);
});

app.post("/api/turns", (req, res) => {
  const { sessionId, physioText, toggles, clientTurnId, timestamp } = req.body;

  if (!sessionId || !physioText) {
    return res.status(400).json({ error: "sessionId and physioText are required" });
  }

  const turnId = uid();

  // respuesta fake (para que la UI funcione ya)
  const medicalResponse = toggles?.postura_inestable
    ? "Alerta: postura inestable. He priorizado seguridad antes de continuar."
    : "OK. Sin incidencias. Continúe con el siguiente paso.";

  const patientResponse = toggles?.postura_inestable
    ? "Antes de levantarte, coloca bien los pies en el suelo y asegúrate de estar estable."
    : "Perfecto. Vamos al siguiente paso con calma.";

  const turn = {
    turnId,
    clientTurnId: clientTurnId ?? null,
    sessionId,
    createdAt: timestamp ?? new Date().toISOString(),
    physioText,
    toggles: toggles ?? {},
    llm: { medicalResponse, patientResponse, actionType: toggles?.postura_inestable ? "safety" : "normal" },
    tts: { status: "ready", wavUrl: null }
  };

  // guardado en memoria
  const arr = turnsBySession.get(sessionId) ?? [];
  arr.push(turn);
  turnsBySession.set(sessionId, arr);
  turnsById.set(turnId, turn);

  // si luego queréis, aquí él meterá Piper y devolverá wavUrl real
  res.json({
    turnId,
    medicalResponse,
    patientResponse,
    ttsStatus: "ready",
    wavUrl: null
  });
});

const PORT = 3001;
app.listen(PORT, () => console.log(`Mock backend running on http://localhost:${PORT}`));
