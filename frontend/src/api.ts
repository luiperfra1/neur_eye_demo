export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL as string;

export type Toggles = Record<string, boolean>;

export type StepStatus = "pending" | "running" | "ready" | "error";

export type Turn = {
  turnId: string;
  clientTurnId: string | null;
  sessionId: string;
  createdAt: string;
  physioText: string;
  toggles: Toggles;

  llm: { status: StepStatus; text: string | null; error: string | null };
  tts: { status: StepStatus; wavUrl: string | null; error: string | null };

  meta?: { requestId?: string; llmMs?: number; ttsMs?: number };
};

export type CreateTurnRequest = {
  sessionId: string;
  physioText: string;
  toggles: Toggles;
  clientTurnId: string;
  timestamp: string;
};

export type CreateTurnResponse = { turn: Turn };

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`${init?.method ?? "GET"} ${path} failed: ${res.status} ${text}`);
  }

  // Para endpoints que devuelven vacío
  const contentType = res.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    // @ts-expect-error - caller eligió T, devolvemos undefined si no hay json
    return undefined;
  }

  return res.json();
}

export async function createTurn(payload: CreateTurnRequest): Promise<CreateTurnResponse> {
  return apiFetch<CreateTurnResponse>("/api/turns", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function getTurns(sessionId: string): Promise<Turn[]> {
  return apiFetch<Turn[]>(`/api/sessions/${sessionId}/turns`);
}

export async function resetSession(sessionId: string): Promise<void> {
  await apiFetch<void>(`/api/sessions/${sessionId}/turns`, { method: "DELETE" });
}

export async function deleteTurn(sessionId: string, turnId: string): Promise<{ ok: true }> {
  return apiFetch<{ ok: true }>(`/api/sessions/${sessionId}/turns/${turnId}`, {
    method: "DELETE",
  });
}
