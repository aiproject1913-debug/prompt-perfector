import { djangoGenerateSuggestions, djangoChat } from "@/integrations/django/client";

export interface PromptSuggestion {
  label: string;
  prompt: string;
}

export async function generatePromptSuggestions(userQuery: string): Promise<PromptSuggestion[]> {
  return djangoGenerateSuggestions(userQuery);
}

export async function sendPromptToAI(
  prompt: string,
  onDelta: (text: string) => void,
  onDone: () => void
) {
  return djangoChat(prompt, onDelta, onDone);
}
