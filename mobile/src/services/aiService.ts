import { fetch as expoFetch } from 'expo/fetch';
import { apiRequest } from './api';
export type AssistantMessage = { role: 'user' | 'assistant'; content: string };
export async function streamChat(
  messages: AssistantMessage[],
  token: string,
  signal: AbortSignal,
  partial: (s: string) => void,
) {
  const base = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '');
  if (!base) throw Error('Check the app connection.');
  const body = { messages: messages.slice(-10).map((m) => ({ ...m, content: m.content.slice(0, 2000) })) };
  const result = await expoFetch(base + '/ai/chat/stream', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
      Accept: 'application/x-ndjson',
    },
    body: JSON.stringify(body),
    signal,
  });
  if (result.status === 404) {
    const response = await apiRequest<{ answer: string }>('/ai/chat', { method: 'POST', token, body });
    if (!response.answer?.trim()) throw Error();
    return response.answer;
  }
  if (!result.ok || !result.body) throw Error(String(result.status));
  const reader = result.body.getReader(),
    decoder = new TextDecoder();
  let buffer = '',
    answer = '',
    last = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop()!;
      for (const line of lines) {
        if (!line.trim()) continue;
        const part = JSON.parse(line);
        if (part.done && answer.trim()) return answer.trim();
        if (typeof part.text !== 'string') throw Error('Interrupted');
        answer += part.text;
        if (Date.now() - last > 55) {
          partial(answer);
          last = Date.now();
        }
      }
    }
    throw Error('Interrupted');
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}
