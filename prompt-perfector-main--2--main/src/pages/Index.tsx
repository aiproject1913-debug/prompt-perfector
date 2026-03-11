import { useState } from "react";
import { motion } from "framer-motion";
import { Zap, RotateCcw } from "lucide-react";
import PromptInput from "@/components/PromptInput";
import SuggestionCard from "@/components/SuggestionCard";
import ResponseDisplay from "@/components/ResponseDisplay";
import { generatePromptSuggestions, sendPromptToAI, PromptSuggestion } from "@/lib/api";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";

const Index = () => {
  const { user } = useAuth();
  const [suggestions, setSuggestions] = useState<PromptSuggestion[]>([]);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isResponding, setIsResponding] = useState(false);
  const [response, setResponse] = useState("");
  const [sentPrompt, setSentPrompt] = useState("");
  const [originalQuery, setOriginalQuery] = useState("");

  const handleGenerate = async (query: string) => {
    setIsGenerating(true);
    setSuggestions([]);
    setSelectedIndex(null);
    setResponse("");
    setSentPrompt("");
    setOriginalQuery(query);

    try {
      const result = await generatePromptSuggestions(query);
      setSuggestions(result);
    } catch (err: any) {
      toast.error(err.message || "Failed to generate suggestions");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSend = async (prompt: string) => {
    setIsResponding(true);
    setResponse("");
    setSentPrompt(prompt);

    let accumulated = "";
    try {
      await sendPromptToAI(
        prompt,
        (delta) => {
          accumulated += delta;
          setResponse(accumulated);
        },
        async () => {
          setIsResponding(false);
          // Save to prompt history
          if (user) {
            const { error } = await supabase.from("prompt_history").insert({
              user_id: user.id,
              original_query: originalQuery,
              selected_prompt: prompt,
              ai_response: accumulated,
            });
            if (error) console.error("Failed to save history:", error);
          }
        }
      );
    } catch (err: any) {
      toast.error(err.message || "Failed to get response");
      setIsResponding(false);
    }
  };

  const handleReset = () => {
    setSuggestions([]);
    setSelectedIndex(null);
    setResponse("");
    setSentPrompt("");
    setOriginalQuery("");
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Background gradient */}
      <div className="fixed inset-0 pointer-events-none">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[800px] h-[600px] bg-primary/[0.03] rounded-full blur-[120px]" />
      </div>

      <div className="relative max-w-3xl mx-auto px-4 pb-12 space-y-10">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="text-center space-y-3"
        >
          <div className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-4 py-1.5 text-xs font-medium text-primary">
            <Zap className="h-3.5 w-3.5" />
            AI Prompt Optimizer
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-foreground">
            Write better prompts,{" "}
            <span className="text-primary">instantly</span>
          </h1>
          <p className="text-muted-foreground text-sm max-w-md mx-auto">
            Type a rough idea and get 5 optimized prompt variants. Select the best one and get your AI response.
          </p>
        </motion.div>

        {/* Input */}
        <PromptInput onGenerate={handleGenerate} isLoading={isGenerating} />

        {/* Suggestions */}
        {suggestions.length > 0 && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="space-y-3"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium text-muted-foreground">
                Optimized Prompts
              </h2>
              <button
                onClick={handleReset}
                className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
            </div>
            <div className="space-y-2.5">
              {suggestions.map((s, i) => (
                <SuggestionCard
                  key={i}
                  label={s.label}
                  prompt={s.prompt}
                  index={i}
                  isSelected={selectedIndex === i}
                  onSelect={() => setSelectedIndex(i)}
                  onSend={() => handleSend(s.prompt)}
                />
              ))}
            </div>
          </motion.div>
        )}

        {/* Response */}
        <ResponseDisplay
          response={response}
          isLoading={isResponding}
          selectedPrompt={sentPrompt}
        />
      </div>
    </div>
  );
};

export default Index;
