import { useEffect, useMemo, useState } from "react";
import { createTurn, getTurns, type Toggles } from "./api";

type TurnUI = {
  clientTurnId: string;
  createdAt: string;
  physioText: string;
  toggles: Toggles;
  medicalResponse?: string;
  patientResponse?: string;
  ttsStatus: "idle" | "generating" | "ready" | "error";
  wavUrl?: string | null;
  errorMsg?: string;
};

function uuid() {
  return crypto.randomUUID();
}

const SESSION_ID = "demo-session-1";

const TOGGLES_LIST = [
  ["freezing", "Paciente inmóvil / Freezing"],
  ["postura_inestable", "Postura incorrecta / peligrosa"],
  ["temblor", "Temblor"],
  ["fatiga", "Ejecución muy lenta (fatiga)"],
  ["ejercicio_completado", "Ejercicio completado"],
  ["no_entendio", "No entendió la instrucción"],
  ["pregunta_procedimiento", "Pregunta sobre el procedimiento"],
] as const;

export default function App() {
  const [toggles, setToggles] = useState<Toggles>(() =>
    Object.fromEntries(TOGGLES_LIST.map(([k]) => [k, false]))
  );
  const [text, setText] = useState("");
  const [turns, setTurns] = useState<TurnUI[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const canSend = useMemo(() => text.trim().length > 0, [text]);

  useEffect(() => {
    (async () => {
      try {
        setLoadingHistory(true);
        const serverTurns = await getTurns(SESSION_ID);
        // pinta lo que venga del backend mock (si lo usas)
        const mapped: TurnUI[] = serverTurns.map((t: any) => ({
          clientTurnId: t.clientTurnId ?? uuid(),
          createdAt: t.createdAt ?? new Date().toISOString(),
          physioText: t.physioText,
          toggles: t.toggles ?? {},
          medicalResponse: t.llm?.medicalResponse,
          patientResponse: t.llm?.patientResponse,
          ttsStatus: t.tts?.status ?? "ready",
          wavUrl: t.tts?.wavUrl ?? null,
        }));
        setTurns(mapped);
      } catch {
        // si no hay backend, no pasa nada para UI
      } finally {
        setLoadingHistory(false);
      }
    })();
  }, []);

  async function onSend() {
    if (!canSend) return;

    const clientTurnId = uuid();
    const now = new Date().toISOString();

    const optimistic: TurnUI = {
      clientTurnId,
      createdAt: now,
      physioText: text.trim(),
      toggles: { ...toggles },
      ttsStatus: "generating",
    };

    setTurns((prev) => [...prev, optimistic]);
    setText("");

    try {
      const resp = await createTurn({
        sessionId: SESSION_ID,
        physioText: optimistic.physioText,
        toggles: optimistic.toggles,
        clientTurnId,
        timestamp: now,
      });

      setTurns((prev) =>
        prev.map((t) =>
          t.clientTurnId !== clientTurnId
            ? t
            : {
                ...t,
                medicalResponse: resp.medicalResponse,
                patientResponse: resp.patientResponse,
                ttsStatus: resp.ttsStatus === "ready" ? "ready" : "generating",
                wavUrl: resp.wavUrl,
              }
        )
      );
    } catch (e: any) {
      setTurns((prev) =>
        prev.map((t) =>
          t.clientTurnId !== clientTurnId
            ? t
            : { ...t, ttsStatus: "error", errorMsg: e?.message ?? "Error" }
        )
      );
    }
  }

  return (
    <div style={{ display: "grid", gridTemplateColumns: "320px 1fr", height: "100vh" }}>
      {/* Left panel */}
      <aside style={{ borderRight: "1px solid #ddd", padding: 16 }}>
        <h3>Contexto (Simulación)</h3>
        <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 12 }}>
          {TOGGLES_LIST.map(([key, label]) => (
            <label key={key} style={{ display: "flex", gap: 10, alignItems: "center" }}>
              <input
                type="checkbox"
                checked={!!toggles[key]}
                onChange={(e) => setToggles((t) => ({ ...t, [key]: e.target.checked }))}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </aside>

      {/* Main */}
      <main style={{ display: "grid", gridTemplateRows: "1fr auto", height: "100%" }}>
        <section style={{ padding: 16, overflow: "auto" }}>
          <h3>Historial</h3>
          {loadingHistory && <p>Cargando historial...</p>}

          <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 12 }}>
            {turns.map((t) => (
              <div key={t.clientTurnId} style={{ border: "1px solid #ddd", borderRadius: 8, padding: 12 }}>
                <div style={{ fontSize: 12, opacity: 0.7 }}>{new Date(t.createdAt).toLocaleString()}</div>

                <div style={{ marginTop: 8 }}>
                  <strong>Fisio:</strong> {t.physioText}
                </div>

                <div style={{ marginTop: 8 }}>
                  <strong>LLM (medical):</strong>{" "}
                  {t.medicalResponse ?? (t.ttsStatus === "generating" ? "..." : "-")}
                </div>

                <div style={{ marginTop: 8 }}>
                  <strong>LLM (patient):</strong>{" "}
                  {t.patientResponse ?? (t.ttsStatus === "generating" ? "..." : "-")}
                </div>

                <div style={{ marginTop: 10 }}>
                  <strong>Audio:</strong>{" "}
                  {t.wavUrl ? (
                    <audio controls src={t.wavUrl} />
                  ) : t.ttsStatus === "generating" ? (
                    <span>Generando...</span>
                  ) : (
                    <span>-</span>
                  )}
                  {t.ttsStatus === "error" && (
                    <div style={{ marginTop: 6, color: "crimson" }}>{t.errorMsg}</div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        <footer style={{ borderTop: "1px solid #ddd", padding: 12, display: "flex", gap: 12 }}>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Escriba una instrucción para el paciente..."
            style={{ flex: 1, padding: 10 }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                onSend();
              }
            }}
          />
          <button onClick={onSend} disabled={!canSend} style={{ padding: "10px 16px" }}>
            Enviar
          </button>
        </footer>
      </main>
    </div>
  );
}
