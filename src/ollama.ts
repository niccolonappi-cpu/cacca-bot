import { config } from "./config.js";

/** Local, free judge: a vision model run by Ollama on this computer (ollama.com). */

export type OllamaMessage = { role: "system" | "user" | "assistant"; content: string; images?: string[] };

export async function ollamaJson(model: string, messages: OllamaMessage[], schema: object): Promise<unknown | null> {
  let res: Response;
  try {
    res = await fetch(`${config.ollamaUrl}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model,
        messages,
        format: schema,
        // Streaming: on a slow computer the answer can take minutes, and a single response would hit the HTTP timeout.
        stream: true,
        options: { temperature: 0 }, // same photo, same vote
      }),
    });
  } catch {
    throw new Error(`Ollama non risponde su ${config.ollamaUrl}. Apri l'app Ollama (o lancia "ollama serve") e riprova.`);
  }
  if (res.status === 404) throw new Error(`Modello "${model}" non trovato. Scaricalo con:  ollama pull ${model}`);
  if (!res.ok || !res.body) throw new Error(`Ollama ha risposto ${res.status}: ${await res.text()}`);

  // NDJSON: one object per line, each with a piece of the reply.
  let text = "";
  let buffer = "";
  const decoder = new TextDecoder();
  const consumeLine = (line: string) => {
    if (!line.trim()) return;
    let obj: { error?: string; message?: { content?: string } };
    try {
      obj = JSON.parse(line);
    } catch {
      throw new Error(`Risposta NDJSON non valida da Ollama: ${line.slice(0, 120)}`);
    }
    if (obj.error) throw new Error(`Ollama: ${obj.error}`);
    text += obj.message?.content ?? "";
  };
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
    buffer += decoder.decode(chunk, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop()!;
    for (const line of lines) consumeLine(line);
  }
  buffer += decoder.decode();
  if (buffer.trim()) consumeLine(buffer);
  try {
    return JSON.parse(text);
  } catch {
    console.warn("[ollama] risposta non valida:", text.slice(0, 200));
    return null;
  }
}
