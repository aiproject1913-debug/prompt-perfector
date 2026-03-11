import { motion } from "framer-motion";
import ReactMarkdown from "react-markdown";
import { Loader2, Copy, Check } from "lucide-react";
import { useState } from "react";

interface ResponseDisplayProps {
  response: string;
  isLoading: boolean;
  selectedPrompt: string;
}

const ResponseDisplay = ({ response, isLoading, selectedPrompt }: ResponseDisplayProps) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(response);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (!response && !isLoading) return null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4 }}
      className="w-full space-y-3"
    >
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium text-muted-foreground">AI Response</h3>
        {response && (
          <button
            onClick={handleCopy}
            className="flex items-center gap-1.5 rounded-md bg-secondary px-2.5 py-1 text-xs text-secondary-foreground transition-colors hover:bg-secondary/80"
          >
            {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
            {copied ? "Copied" : "Copy"}
          </button>
        )}
      </div>

      {selectedPrompt && (
        <div className="rounded-lg bg-primary/5 border border-primary/20 px-4 py-2">
          <p className="text-xs text-primary font-mono">Prompt: {selectedPrompt}</p>
        </div>
      )}

      <div className="glass rounded-xl p-5">
        {isLoading && !response ? (
          <div className="flex items-center gap-3 text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
            <span className="text-sm animate-pulse-glow">Generating response...</span>
          </div>
        ) : (
          <div className="prose prose-invert prose-sm max-w-none prose-headings:text-foreground prose-p:text-foreground/85 prose-code:text-primary prose-code:bg-primary/10 prose-code:rounded prose-code:px-1.5 prose-code:py-0.5 prose-pre:bg-muted prose-pre:border prose-pre:border-border">
            <ReactMarkdown>{response}</ReactMarkdown>
          </div>
        )}
      </div>
    </motion.div>
  );
};

export default ResponseDisplay;
