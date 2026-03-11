import { supabase } from "@/integrations/supabase/client";

export interface PromptSuggestion {
  label: string;
  prompt: string;
}

export async function generatePromptSuggestions(userQuery: string): Promise<PromptSuggestion[]> {
  const { data, error } = await supabase.functions.invoke("prompt-optimizer", {
    body: { action: "suggest", query: userQuery },
  });

  if (error) throw new Error(error.message || "Failed to generate suggestions");
  return data.suggestions;
}

export async function sendPromptToAI(
  prompt: string,
  onDelta: (text: string) => void,
  onDone: () => void
) {
  const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/prompt-optimizer`;

  const resp = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
    },
    body: JSON.stringify({ action: "chat", prompt }),
  });

  if (!resp.ok || !resp.body) {
    const errText = await resp.text();
    throw new Error(errText || "Failed to get AI response");
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let newlineIndex: number;
    while ((newlineIndex = buffer.indexOf("\n")) !== -1) {
      let line = buffer.slice(0, newlineIndex);
      buffer = buffer.slice(newlineIndex + 1);
      if (line.endsWith("\r")) line = line.slice(0, -1);
      if (line.startsWith(":") || line.trim() === "") continue;
      if (!line.startsWith("data: ")) continue;

      const jsonStr = line.slice(6).trim();
      if (jsonStr === "[DONE]") {
        onDone();
        return;
      }

      try {
        const parsed = JSON.parse(jsonStr);
        const content = parsed.choices?.[0]?.delta?.content;
        if (content) onDelta(content);
      } catch {
        buffer = line + "\n" + buffer;
        break;
      }
    }
  }
  onDone();
}
