

# NeurEYE – Demo de Interfaz Conversacional

**Frontend React + Backend Stub extensible (LLM / TTS ready)**

Este repositorio contiene una **demo interna end-to-end** de la interfaz conversacional del proyecto **NeurEYE**, diseñada para simular la interacción entre un fisioterapeuta y un paciente, incorporando:

* Texto del fisioterapeuta
* Contexto de sensores simulados (*toggles*)
* Procesamiento por LLM
* Síntesis de audio (TTS)

El objetivo principal del diseño es **permitir sustituir el backend stub por un backend real con LLM + TTS sin modificar el frontend**.

---

## 📁 Estructura del repositorio

```
neur-eye-demo/
├── frontend/        # Interfaz web (React + TypeScript)
├── backend-mock/    # Backend stub (Node.js + Express)
└── README.md
```

---

## 🧠 Visión general del sistema

### Flujo actual (demo)

1. El fisioterapeuta introduce una instrucción en la interfaz.
2. El frontend envía un turno al backend con:

   * Texto del fisio
   * Estado de los toggles (sensores simulados)
   * Identificadores de sesión y turno
3. El backend:

   * Registra el turno
   * Simula el procesamiento del LLM
   * Simula el procesamiento del TTS
4. El frontend:

   * Muestra el texto generado
   * Reproduce el audio cuando está disponible
   * Actualiza el estado del turno automáticamente

### Idea clave del diseño

* El **frontend no sabe nada** de cómo funciona el LLM o el TTS
* El backend expone un **contrato estable de turnos**
* El sistema está preparado para **procesamiento asíncrono real**

---

## 🖥️ Frontend (`/frontend`)

### Stack

* React
* TypeScript
* Vite
* CSS puro (sin librerías UI externas)

### Responsabilidades

* Interfaz del fisioterapeuta
* Gestión de toggles (simulación de sensores)
* Envío de turnos al backend
* Visualización del historial
* Reproducción de audio
* Polling automático de estados (`pending / running / ready / error`)

### Toggles (sensores simulados)

Actualmente se manejan **5 toggles**, enviados tal cual al backend:

```ts
[ ] Paciente inmóvil / Bloqueo (freezing)
[ ] Postura incorrecta / peligrosa
[ ] Ejecución muy lenta (fatiga)
[ ] Objeto erróneo (fallo cognitivo)
[ ] Ejercicio completado
```

Estos toggles **forman parte del contexto del LLM** y se almacenan por turno.

---

## 🔁 Modelo de Turno (contrato real)

El frontend trabaja con un modelo de **turno asíncrono**, no con una simple respuesta inmediata.

```ts
type Turn = {
  turnId: string;
  clientTurnId: string | null;
  sessionId: string;
  createdAt: string;
  physioText: string;
  toggles: Record<string, boolean>;

  llm: {
    status: "pending" | "running" | "ready" | "error";
    text: string | null;
    error: string | null;
  };

  tts: {
    status: "pending" | "running" | "ready" | "error";
    wavUrl: string | null;
    error: string | null;
  };

  meta?: {
    requestId?: string;
    llmMs?: number;
    ttsMs?: number;
  };
};
```

👉 **Este es el contrato importante**.
Cualquier backend real debe respetar esta estructura.

---

## ⚙️ Backend Stub (`/backend-mock`)

Este backend es **un stub temporal**, pensado únicamente para:

* Permitir pruebas end-to-end
* Definir claramente el contrato backend ↔ frontend
* Simular latencias reales de LLM y TTS

### Stack

* Node.js
* Express
* CORS
* Almacenamiento en memoria (RAM)

### Qué hace actualmente

* Recibe turnos desde el frontend
* Guarda el historial por sesión
* Simula:

  * Procesamiento LLM (≈1.2s)
  * Procesamiento TTS (≈1.2s)
* Devuelve un audio estático por defecto

⚠️ No hay LLM ni TTS real conectados.

---

## 🔌 Endpoint principal

### `POST /api/turns`

#### Request (frontend → backend)

```json
{
  "sessionId": "demo-session-1",
  "physioText": "Dile que levante la mano",
  "toggles": {
    "freezing": false,
    "postura_inestable": false,
    "fatiga": true,
    "objeto_erroneo": false,
    "ejercicio_completado": false
  },
  "clientTurnId": "uuid-generado-frontend",
  "timestamp": "2026-01-28T10:15:30.000Z"
}
```

Este payload **ya es el contrato definitivo** que consumirá el LLM.

---

#### Response inicial

```json
{
  "turn": {
    "turnId": "uuid-backend",
    "sessionId": "demo-session-1",
    "createdAt": "ISO_DATE",
    "physioText": "...",
    "toggles": { ... },
    "llm": { "status": "running", "text": null, "error": null },
    "tts": { "status": "pending", "wavUrl": null, "error": null }
  }
}
```

El procesamiento continúa **asíncronamente**.

---

### `GET /api/sessions/:sessionId/turns`

El frontend hace polling mientras haya turnos en estado `pending` o `running`.

Esto permite:

* UI reactiva
* Integración sencilla con workers, colas o microservicios

---

## 🔊 Audio por defecto (demo)

El backend expone un audio fijo desde:

```
backend-mock/public/default.wav
```

Disponible en:

```
http://localhost:3001/static/default.wav
```

Esto permite probar:

* Reproductor
* Flujo completo
* UX realista

👉 En un backend real, esta URL debe apuntar a audio generado dinámicamente.

---

## ▶️ Ejecución de la demo

### Backend

```bash
cd backend-mock
npm install
npm run dev
```

Corre en:

```
http://localhost:3001
```

---

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Corre en:

```
http://localhost:5173
```

---

## 🧩 Punto de integración del LLM / TTS (clave)

Archivo:

```
backend-mock/index.js
```

Zona crítica:

```js
app.post("/api/turns", async (req, res) => {
  // Aquí se debe:
  // - Construir prompt usando physioText + toggles + historial
  // - Llamar al LLM
  // - Guardar resultado en turn.llm
  // - Generar audio (Piper, etc.)
  // - Actualizar turn.tts.wavUrl
});
```

👉 El frontend **no necesita ningún cambio** para integrar:

* LLM real
* TTS real
* Persistencia (DB)
* Workers o colas

---

## 🎯 Objetivos de diseño

* Separación estricta UI / lógica
* Contrato backend estable
* Procesamiento asíncrono desde el inicio
* Preparado para sensores reales
* Fácil de extender y depurar


