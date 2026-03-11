import { Check, Send } from "lucide-react";
import { motion } from "framer-motion";

interface SuggestionCardProps {
  label: string;
  prompt: string;
  index: number;
  isSelected: boolean;
  onSelect: () => void;
  onSend: () => void;
}

const labelColors: Record<string, string> = {
  "Short": "bg-primary/20 text-primary",
  "Detailed": "bg-blue-500/20 text-blue-400",
  "Step-by-Step": "bg-amber-500/20 text-amber-400",
  "Expert": "bg-purple-500/20 text-purple-400",
  "Beginner": "bg-emerald-500/20 text-emerald-400",
};

const SuggestionCard = ({ label, prompt, index, isSelected, onSelect, onSend }: SuggestionCardProps) => {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: index * 0.08 }}
      onClick={onSelect}
      className={`group relative cursor-pointer rounded-xl border p-4 transition-all duration-200 ${
        isSelected
          ? "border-primary/50 bg-primary/5 glow-border"
          : "border-border bg-card hover:border-primary/30 hover:bg-card/80"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 space-y-2">
          <span className={`inline-block rounded-md px-2 py-0.5 text-xs font-medium ${labelColors[label] || "bg-muted text-muted-foreground"}`}>
            {label}
          </span>
          <p className="text-sm leading-relaxed text-foreground/90">{prompt}</p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {isSelected && (
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              className="rounded-full bg-primary/20 p-1"
            >
              <Check className="h-3.5 w-3.5 text-primary" />
            </motion.div>
          )}
          <button
            onClick={(e) => {
              e.stopPropagation();
              onSend();
            }}
            className="rounded-lg bg-secondary p-2 text-secondary-foreground opacity-0 transition-all hover:bg-primary hover:text-primary-foreground group-hover:opacity-100"
            title="Send this prompt"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </motion.div>
  );
};

export default SuggestionCard;
