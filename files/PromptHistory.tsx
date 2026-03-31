import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { History, Search, Trash2, Copy, ChevronDown, ChevronUp } from "lucide-react";
import { djangoDb } from "@/integrations/django/client";
import { useAuth } from "@/hooks/useAuth";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { toast } from "sonner";

interface HistoryItem {
  id: string;
  original_query: string;
  selected_prompt: string;
  ai_response: string | null;
  created_at: string;
}

const PromptHistory = () => {
  const { user } = useAuth();
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    const fetchHistory = async () => {
      const res = await fetch("http://127.0.0.1:8000/api/history/", {
        headers: {
          Authorization: `Bearer ${localStorage.getItem("auth_token")}`,
        },
      });
      const json = await res.json();
      setItems(json.data || []);
      setLoading(false);
    };
    fetchHistory();
  }, [user]);

  const filtered = items.filter(
    (i) =>
      i.original_query.toLowerCase().includes(search.toLowerCase()) ||
      i.selected_prompt.toLowerCase().includes(search.toLowerCase())
  );

  const handleDelete = async (id: string) => {
    const res = await fetch(`http://127.0.0.1:8000/api/history/?id=${id}`, {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${localStorage.getItem("auth_token")}`,
      },
    });
    if (!res.ok) { toast.error("Failed to delete"); return; }
    setItems((prev) => prev.filter((i) => i.id !== id));
    toast.success("Deleted");
  };

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
          <History className="h-6 w-6 text-primary" />Prompt History
        </h1>
        <p className="text-sm text-muted-foreground mt-1">Browse and reuse your past prompts</p>
      </motion.div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input placeholder="Search prompts..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10 bg-card border-border" />
      </div>

      {loading ? (
        <div className="flex justify-center py-20">
          <div className="animate-spin h-8 w-8 border-2 border-primary border-t-transparent rounded-full" />
        </div>
      ) : filtered.length === 0 ? (
        <p className="text-center text-muted-foreground py-20">No prompts found</p>
      ) : (
        <div className="space-y-3">
          {filtered.map((item, i) => (
            <motion.div key={item.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}>
              <Card className="bg-card border-border p-4 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-muted-foreground">
                      {new Date(item.created_at).toLocaleDateString()} · {new Date(item.created_at).toLocaleTimeString()}
                    </p>
                    <p className="text-sm font-medium text-foreground mt-1 truncate">{item.original_query}</p>
                    <p className="text-xs text-muted-foreground mt-1 truncate">→ {item.selected_prompt}</p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground"
                      onClick={() => { navigator.clipboard.writeText(item.selected_prompt); toast.success("Copied!"); }}>
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground" onClick={() => handleDelete(item.id)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground"
                      onClick={() => setExpandedId(expandedId === item.id ? null : item.id)}>
                      {expandedId === item.id ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                    </Button>
                  </div>
                </div>
                {expandedId === item.id && item.ai_response && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
                    className="border-t border-border pt-3 mt-2">
                    <p className="text-xs text-muted-foreground mb-1">AI Response:</p>
                    <p className="text-sm text-foreground whitespace-pre-wrap max-h-60 overflow-auto">{item.ai_response}</p>
                  </motion.div>
                )}
              </Card>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
};

export default PromptHistory;