export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL as string;

export type Toggles = Record<string, boolean>;

export type CreateTurnRequest = {
  sessionId: string;
  physioText: string;
  toggles: Toggles;
  clientTurnId: string;
  timestamp: string;
};

export type CreateTurnResponse = {
  turnId: string;
  medicalResponse: string;
  patientResponse: string;
  ttsStatus: "ready" | "generating" | "error";
  wavUrl: string | null;
};

export async function createTurn(payload: CreateTurnRequest): Promise<CreateTurnResponse> {
  const res = await fetch(`${API_BASE_URL}/api/turns`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`POST /api/turns failed: ${res.status} ${text}`);
  }
  return res.json();
}

export async function getTurns(sessionId: string) {
  const res = await fetch(`${API_BASE_URL}/api/sessions/${sessionId}/turns`);
  if (!res.ok) throw new Error("GET turns failed");
  return res.json();
}
