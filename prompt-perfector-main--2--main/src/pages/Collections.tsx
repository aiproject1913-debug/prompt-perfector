import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { FolderHeart, Plus, Trash2, Copy, ChevronRight } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

interface Collection {
  id: string;
  name: string;
  description: string | null;
  created_at: string;
}

interface CollectionPrompt {
  id: string;
  prompt_text: string;
  label: string | null;
  created_at: string;
}

const Collections = () => {
  const { user } = useAuth();
  const [collections, setCollections] = useState<Collection[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCollection, setSelectedCollection] = useState<Collection | null>(null);
  const [prompts, setPrompts] = useState<CollectionPrompt[]>([]);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newPromptText, setNewPromptText] = useState("");
  const [newPromptLabel, setNewPromptLabel] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [addPromptOpen, setAddPromptOpen] = useState(false);

  const fetchCollections = async () => {
    if (!user) return;
    const { data } = await supabase
      .from("prompt_collections")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });
    setCollections((data as Collection[]) || []);
    setLoading(false);
  };

  const fetchPrompts = async (collectionId: string) => {
    const { data } = await supabase
      .from("collection_prompts")
      .select("*")
      .eq("collection_id", collectionId)
      .order("created_at", { ascending: false });
    setPrompts((data as CollectionPrompt[]) || []);
  };

  useEffect(() => { fetchCollections(); }, [user]);

  useEffect(() => {
    if (selectedCollection) fetchPrompts(selectedCollection.id);
  }, [selectedCollection]);

  const handleCreateCollection = async () => {
    if (!user || !newName.trim()) return;
    const { error } = await supabase.from("prompt_collections").insert({
      user_id: user.id,
      name: newName.trim(),
      description: newDesc.trim() || null,
    } as any);
    if (error) { toast.error("Failed to create"); return; }
    setNewName(""); setNewDesc(""); setDialogOpen(false);
    toast.success("Collection created");
    fetchCollections();
  };

  const handleDeleteCollection = async (id: string) => {
    const { error } = await supabase.from("prompt_collections").delete().eq("id", id);
    if (error) { toast.error("Failed to delete"); return; }
    if (selectedCollection?.id === id) { setSelectedCollection(null); setPrompts([]); }
    setCollections((prev) => prev.filter((c) => c.id !== id));
    toast.success("Deleted");
  };

  const handleAddPrompt = async () => {
    if (!selectedCollection || !newPromptText.trim()) return;
    const { error } = await supabase.from("collection_prompts").insert({
      collection_id: selectedCollection.id,
      prompt_text: newPromptText.trim(),
      label: newPromptLabel.trim() || null,
    } as any);
    if (error) { toast.error("Failed to add prompt"); return; }
    setNewPromptText(""); setNewPromptLabel(""); setAddPromptOpen(false);
    toast.success("Prompt added");
    fetchPrompts(selectedCollection.id);
  };

  const handleDeletePrompt = async (id: string) => {
    const { error } = await supabase.from("collection_prompts").delete().eq("id", id);
    if (error) { toast.error("Failed to delete"); return; }
    setPrompts((prev) => prev.filter((p) => p.id !== id));
    toast.success("Deleted");
  };

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <FolderHeart className="h-6 w-6 text-primary" />
            Collections
          </h1>
          <p className="text-sm text-muted-foreground mt-1">Organize your favorite prompts</p>
        </div>
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button size="sm" className="gap-1.5">
              <Plus className="h-4 w-4" /> New Collection
            </Button>
          </DialogTrigger>
          <DialogContent className="bg-card border-border">
            <DialogHeader>
              <DialogTitle>Create Collection</DialogTitle>
            </DialogHeader>
            <div className="space-y-3 mt-2">
              <Input placeholder="Collection name" value={newName} onChange={(e) => setNewName(e.target.value)} className="bg-background border-border" />
              <Input placeholder="Description (optional)" value={newDesc} onChange={(e) => setNewDesc(e.target.value)} className="bg-background border-border" />
              <Button onClick={handleCreateCollection} disabled={!newName.trim()} className="w-full">Create</Button>
            </div>
          </DialogContent>
        </Dialog>
      </motion.div>

      {loading ? (
        <div className="flex justify-center py-20">
          <div className="animate-spin h-8 w-8 border-2 border-primary border-t-transparent rounded-full" />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Collections list */}
          <div className="space-y-2">
            {collections.length === 0 ? (
              <p className="text-sm text-muted-foreground py-10 text-center">No collections yet</p>
            ) : (
              collections.map((col) => (
                <Card
                  key={col.id}
                  className={`bg-card border-border cursor-pointer transition-colors hover:bg-muted/50 ${selectedCollection?.id === col.id ? "ring-1 ring-primary" : ""}`}
                  onClick={() => setSelectedCollection(col)}
                >
                  <CardContent className="p-3 flex items-center justify-between">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">{col.name}</p>
                      {col.description && <p className="text-xs text-muted-foreground truncate">{col.description}</p>}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground" onClick={(e) => { e.stopPropagation(); handleDeleteCollection(col.id); }}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </div>

          {/* Prompts in selected collection */}
          <div className="md:col-span-2 space-y-3">
            {selectedCollection ? (
              <>
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-medium text-muted-foreground">{selectedCollection.name}</h2>
                  <Dialog open={addPromptOpen} onOpenChange={setAddPromptOpen}>
                    <DialogTrigger asChild>
                      <Button variant="outline" size="sm" className="gap-1.5">
                        <Plus className="h-3.5 w-3.5" /> Add Prompt
                      </Button>
                    </DialogTrigger>
                    <DialogContent className="bg-card border-border">
                      <DialogHeader>
                        <DialogTitle>Add Prompt</DialogTitle>
                      </DialogHeader>
                      <div className="space-y-3 mt-2">
                        <Input placeholder="Label (optional)" value={newPromptLabel} onChange={(e) => setNewPromptLabel(e.target.value)} className="bg-background border-border" />
                        <textarea
                          placeholder="Prompt text"
                          value={newPromptText}
                          onChange={(e) => setNewPromptText(e.target.value)}
                          className="flex min-h-24 w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        />
                        <Button onClick={handleAddPrompt} disabled={!newPromptText.trim()} className="w-full">Add</Button>
                      </div>
                    </DialogContent>
                  </Dialog>
                </div>
                {prompts.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-10 text-center">No prompts in this collection</p>
                ) : (
                  prompts.map((p) => (
                    <Card key={p.id} className="bg-card border-border p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          {p.label && <span className="text-xs font-medium text-primary">{p.label}</span>}
                          <p className="text-sm text-foreground mt-0.5">{p.prompt_text}</p>
                        </div>
                        <div className="flex gap-1 shrink-0">
                          <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground" onClick={() => { navigator.clipboard.writeText(p.prompt_text); toast.success("Copied"); }}>
                            <Copy className="h-3.5 w-3.5" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground" onClick={() => handleDeletePrompt(p.id)}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    </Card>
                  ))
                )}
              </>
            ) : (
              <p className="text-sm text-muted-foreground py-10 text-center">Select a collection to view prompts</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default Collections;
