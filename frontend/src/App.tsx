import { useEffect, useMemo, useState } from "react";
import { createTurn, getTurns, resetSession, deleteTurn, type Toggles, type Turn, type StepStatus } from "./api";

import "./App.css";

type TurnUI = {
  // backend
  turnId?: string | null;
  clientTurnId: string;
  sessionId: string;
  createdAt: string;
  physioText: string;
  toggles: Toggles;
  llm: { status: StepStatus; text: string | null; error: string | null };
  tts: { status: StepStatus; wavUrl: string | null; error: string | null };

  // ui-only
  deleting?: boolean;
};

function uuid() {
  return crypto.randomUUID();
}

const SESSION_ID = "demo-session-1";

const TOGGLES_LIST = [
  ["freezing", "Paciente inmóvil / Bloqueo (Freezing)"],
  ["postura_inestable", "Postura incorrecta / peligrosa (Riesgo de caída)"],
  ["fatiga", "Ejecución muy lenta (Fatiga)"],
  ["objeto_erroneo", "Objeto erróneo (Fallo cognitivo)"],
  ["ejercicio_completado", "Ejercicio completado"],
] as const;


const TOGGLE_LABELS = Object.fromEntries(TOGGLES_LIST);

function getActiveToggleLabels(toggles: Toggles) {
  return Object.entries(toggles)
    .filter(([, v]) => v)
    .map(([k]) => TOGGLE_LABELS[k as keyof typeof TOGGLE_LABELS] ?? k);
}

function makeDefaultToggles(): Toggles {
  return Object.fromEntries(TOGGLES_LIST.map(([k]) => [k, false])) as Toggles;
}

function mapTurnToUI(t: Turn): TurnUI {
  return {
    turnId: t.turnId,
    clientTurnId: t.clientTurnId ?? uuid(),
    sessionId: t.sessionId,
    createdAt: t.createdAt,
    physioText: t.physioText,
    toggles: t.toggles ?? {},
    llm: t.llm ?? { status: "pending", text: null, error: null },
    tts: t.tts ?? { status: "pending", wavUrl: null, error: null },
  };
}

function hasRunning(turns: TurnUI[]) {
  return turns.some(
    (t) =>
      t.llm.status === "pending" ||
      t.llm.status === "running" ||
      t.tts.status === "pending" ||
      t.tts.status === "running"
  );
}

export default function App() {
  const [toggles, setToggles] = useState<Toggles>(() => makeDefaultToggles());
  const [text, setText] = useState("");
  const [turns, setTurns] = useState<TurnUI[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [resetting, setResetting] = useState(false);

  // Lock de envío (si hay request en vuelo, se bloquea enviar)
  const [inFlight, setInFlight] = useState<Set<string>>(() => new Set());
  const isSendingLocked = inFlight.size > 0;

  const canSend = useMemo(() => {
    return text.trim().length > 0 && !resetting && !isSendingLocked;
  }, [text, resetting, isSendingLocked]);

  // Carga inicial
  useEffect(() => {
    (async () => {
      try {
        setLoadingHistory(true);
        const serverTurns = await getTurns(SESSION_ID);
        setTurns(serverTurns.map(mapTurnToUI));
      } catch {
        // ok
      } finally {
        setLoadingHistory(false);
      }
    })();
  }, []);

  // Polling automático mientras haya estados pending/running
  useEffect(() => {
    if (loadingHistory) return;
    if (!hasRunning(turns)) return;

    const id = window.setInterval(async () => {
      try {
        const serverTurns = await getTurns(SESSION_ID);
        setTurns((prev) => {
          // Conserva flags UI (deleting) por clientTurnId
          const prevByClient = new Map(prev.map((x) => [x.clientTurnId, x]));
          const mapped = serverTurns.map(mapTurnToUI).map((x) => {
            const old = prevByClient.get(x.clientTurnId);
            return old ? { ...x, deleting: old.deleting } : x;
          });
          return mapped;
        });
      } catch {
        // si falla polling, no rompemos la UI
      }
    }, 1200);

    return () => window.clearInterval(id);
  }, [turns, loadingHistory]);

  async function onSend() {
    if (!canSend) return;

    const clientTurnId = uuid();
    const now = new Date().toISOString();

    // Turno optimista (antes de respuesta del backend)
    const optimistic: TurnUI = {
      turnId: null,
      clientTurnId,
      sessionId: SESSION_ID,
      createdAt: now,
      physioText: text.trim(),
      toggles: { ...toggles },
      llm: { status: "running", text: null, error: null },
      tts: { status: "pending", wavUrl: null, error: null },
    };

    setTurns((prev) => [...prev, optimistic]);
    setText("");

    setInFlight((prev) => {
      const next = new Set(prev);
      next.add(clientTurnId);
      return next;
    });

    const payload = {
      sessionId: SESSION_ID,
      physioText: optimistic.physioText,
      toggles: optimistic.toggles,
      clientTurnId,
      timestamp: now,
    };

    try {
      const resp = await createTurn(payload);

      setTurns((prev) =>
        prev.map((t) =>
          t.clientTurnId !== clientTurnId
            ? t
            : {
                ...t,
                turnId: resp.turn.turnId,
                createdAt: resp.turn.createdAt,
                llm: resp.turn.llm,
                tts: resp.turn.tts,
              }
        )
      );
    } catch (e: any) {
      setTurns((prev) =>
        prev.map((t) =>
          t.clientTurnId !== clientTurnId
            ? t
            : {
                ...t,
                llm: { status: "error", text: null, error: e?.message ?? "Error" },
                tts: { status: "pending", wavUrl: null, error: null },
              }
        )
      );
    } finally {
      setInFlight((prev) => {
        const next = new Set(prev);
        next.delete(clientTurnId);
        return next;
      });
    }
  }

  async function deleteOneTurn(t: TurnUI) {
    if (resetting || loadingHistory || isSendingLocked) return;

    if (!t.turnId) {
      alert("Este turno aún no tiene turnId (todavía se está creando). Espere un momento.");
      return;
    }

    // Si está corriendo, bloquear borrado para evitar inconsistencias
    if (
      t.llm.status === "pending" ||
      t.llm.status === "running" ||
      t.tts.status === "pending" ||
      t.tts.status === "running"
    ) {
      alert("Este turno está en proceso. Espere a que termine para borrarlo.");
      return;
    }

    const ok = window.confirm("¿Borrar este turno?");
    if (!ok) return;

    const turnId = t.turnId;
    const clientTurnId = t.clientTurnId;

    setTurns((prev) =>
      prev.map((x) => (x.clientTurnId === clientTurnId ? { ...x, deleting: true } : x))
    );

    try {
      await deleteTurn(SESSION_ID, turnId);
      setTurns((prev) => prev.filter((x) => x.clientTurnId !== clientTurnId));
    } catch (e: any) {
      setTurns((prev) =>
        prev.map((x) => (x.clientTurnId === clientTurnId ? { ...x, deleting: false } : x))
      );
      alert(e?.message ?? "No se pudo borrar el turno");
    }
  }

  async function resetAll() {
    if (resetting || isSendingLocked) return;

    const ok = window.confirm("Esto borrará el historial de la sesión en la base de datos. ¿Continuar?");
    if (!ok) return;

    try {
      setResetting(true);
      await resetSession(SESSION_ID);
      setTurns([]);
      setText("");
      setToggles(makeDefaultToggles());
    } catch (e: any) {
      alert(e?.message ?? "No se pudo resetear la sesión");
    } finally {
      setResetting(false);
    }
  }

  function stepBadgeClass(status: StepStatus) {
    if (status === "ready") return "badge ok";
    if (status === "running") return "badge gen";
    if (status === "pending") return "badge gen";
    if (status === "error") return "badge err";
    return "badge";
  }

  function stepBadgeText(step: "LLM" | "TTS", status: StepStatus) {
    if (status === "ready") return `${step} listo`;
    if (status === "running") return `${step} procesando`;
    if (status === "pending") return `${step} pendiente`;
    if (status === "error") return `${step} error`;
    return `${step}`;
  }

  const activeCount = Object.values(toggles).filter(Boolean).length;

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="panel">
          <h3>Contexto</h3>
          <div className="pill">Toggles activos: {activeCount}</div>

          <div className="toggleList" style={{ marginTop: 12 }}>
            {TOGGLES_LIST.map(([key, label]) => (
              <div key={key} className="toggle">
                <div className="toggle-left">
                  <div className="toggle-label">{label}</div>
                  <div className="toggle-key">{key}</div>
                </div>

                <label className="switch" aria-label={label}>
                  <input
                    type="checkbox"
                    checked={!!toggles[key]}
                    onChange={(e) => setToggles((t) => ({ ...t, [key]: e.target.checked }))}
                    disabled={resetting || isSendingLocked}
                  />
                  <span className="slider" />
                </label>
              </div>
            ))}
          </div>
        </div>
      </aside>

      <main className="main">
        <div className="header">
          <div className="h-title">
            <h2>Historial</h2>
            <p>Sesión: {SESSION_ID}</p>
          </div>

          <div className="headerActions">
            <div className="pill">{loadingHistory ? "Cargando..." : `${turns.length} turnos`}</div>

            <button
              className="button button-danger"
              onClick={resetAll}
              disabled={resetting || loadingHistory || isSendingLocked}
              title="Borrar historial de la sesión"
            >
              {resetting ? "Reseteando..." : "Reset"}
            </button>
          </div>
        </div>

        <section className="content">
          <div className="turns">
            {turns.map((t) => (
              <div key={t.clientTurnId} className="card">
                <div className="cardHeader">
                  <div className="timestamp">{new Date(t.createdAt).toLocaleString()}</div>

                  <div className="status" style={{ display: "flex", alignItems: "center" }}>
                    <span className={stepBadgeClass(t.llm.status)} style={{ marginRight: 8 }}>
                      {stepBadgeText("LLM", t.llm.status)}
                    </span>
                    <span className={stepBadgeClass(t.tts.status)} style={{ marginRight: 10 }}>
                      {stepBadgeText("TTS", t.tts.status)}
                    </span>

                    <button
                      className="button button-danger"
                      onClick={() => deleteOneTurn(t)}
                      disabled={resetting || loadingHistory || t.deleting || isSendingLocked}
                      title="Borrar turno"
                      aria-label="Borrar turno"
                    >
                      {t.deleting ? "Borrando..." : "Borrar"}
                    </button>
                  </div>
                </div>

                <div className="row">
                  <div className="k">Fisio</div>
                  <div className="v">{t.physioText}</div>
                </div>

                <div className="row">
                  <div className="k">LLM</div>
                  <div className="v">
                    {t.llm.text ??
                      (t.llm.status === "running" || t.llm.status === "pending" ? "..." : "-")}
                    {t.llm.status === "error" && t.llm.error && (
                      <div className="errorText">{t.llm.error}</div>
                    )}
                  </div>
                </div>

                <div className="row">
                  <div className="k">Flags</div>
                  <div className="v">
                    {getActiveToggleLabels(t.toggles).length > 0 ? (
                      <div className="flags">
                        {getActiveToggleLabels(t.toggles).map((label) => (
                          <span key={label} className="flag">
                            {label}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span style={{ color: "var(--muted)" }}>Ninguno</span>
                    )}
                  </div>
                </div>



                <div className="audioRow">
                  <div className="k">Audio</div>
                  <div className="v" style={{ width: "100%", maxWidth: 720 }}>
                    {t.tts.wavUrl ? (
                      <audio controls src={t.tts.wavUrl} />
                    ) : t.tts.status === "running" || t.tts.status === "pending" ? (
                      <span style={{ color: "var(--muted)" }}>Generando...</span>
                    ) : (
                      <span style={{ color: "var(--muted)" }}>-</span>
                    )}
                    {t.tts.status === "error" && t.tts.error && (
                      <div className="errorText">{t.tts.error}</div>
                    )}
                  </div>
                </div>

                {/* Debug opcional (déjelo si quiere ayudar al integrador)
                <div className="row">
                  <div className="k">IDs</div>
                  <div className="v" style={{ color: "var(--muted)", fontSize: 12 }}>
                    turnId: {t.turnId ?? "-"} | clientTurnId: {t.clientTurnId}
                  </div>
                </div>
                */}
              </div>
            ))}
          </div>
        </section>

        <footer className="footer">
          <input
            className="input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={isSendingLocked ? "Enviando... espere la respuesta" : "Escriba una instrucción..."}
            disabled={resetting || isSendingLocked}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                if (canSend) onSend();
              }
            }}
          />
          <button className="button" onClick={onSend} disabled={!canSend}>
            {isSendingLocked ? "Enviando..." : "Enviar"}
          </button>
        </footer>
      </main>
    </div>
  );
}
