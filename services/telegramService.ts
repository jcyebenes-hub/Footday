// Telegram se envía desde el servidor local: el token nunca vive en el cliente.
async function postJson(url: string, body: unknown): Promise<boolean> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      console.error(data?.error || `Telegram respondió HTTP ${response.status}`);
      return false;
    }
    return true;
  } catch {
    console.error("No se pudo contactar con el servidor local para enviar a Telegram.");
    return false;
  }
}

export const sendTelegramMessage = (text: string): Promise<boolean> =>
  postJson("/api/telegram/message", { text });

export const sendTelegramPhoto = (base64Image: string): Promise<boolean> =>
  postJson("/api/telegram/photo", { image: base64Image });
