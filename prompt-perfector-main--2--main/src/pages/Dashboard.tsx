import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { BarChart3, Zap, Clock, TrendingUp } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, AreaChart, Area } from "recharts";

interface Stats {
  totalPrompts: number;
  thisWeek: number;
  avgResponseLen: number;
  dailyData: { date: string; count: number }[];
}

const Dashboard = () => {
  const { user } = useAuth();
  const [stats, setStats] = useState<Stats>({
    totalPrompts: 0,
    thisWeek: 0,
    avgResponseLen: 0,
    dailyData: [],
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    const fetchStats = async () => {
      const { data: history } = await supabase
        .from("prompt_history")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: true });

      if (!history) { setLoading(false); return; }

      const now = new Date();
      const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      const thisWeek = history.filter(h => new Date(h.created_at) >= weekAgo).length;
      const avgLen = history.length > 0
        ? Math.round(history.reduce((acc, h) => acc + (h.ai_response?.length || 0), 0) / history.length)
        : 0;

      // Group by date for chart
      const dateMap: Record<string, number> = {};
      const last7 = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(now.getTime() - (6 - i) * 24 * 60 * 60 * 1000);
        return d.toISOString().split("T")[0];
      });
      last7.forEach(d => (dateMap[d] = 0));
      history.forEach(h => {
        const d = h.created_at.split("T")[0];
        if (dateMap[d] !== undefined) dateMap[d]++;
      });

      setStats({
        totalPrompts: history.length,
        thisWeek,
        avgResponseLen: avgLen,
        dailyData: last7.map(date => ({ date: date.slice(5), count: dateMap[date] })),
      });
      setLoading(false);
    };
    fetchStats();
  }, [user]);

  const statCards = [
    { label: "Total Prompts", value: stats.totalPrompts, icon: Zap, color: "text-primary" },
    { label: "This Week", value: stats.thisWeek, icon: TrendingUp, color: "text-emerald-400" },
    { label: "Avg Response", value: `${stats.avgResponseLen} chars`, icon: Clock, color: "text-amber-400" },
  ];

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-8">
      <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
          <BarChart3 className="h-6 w-6 text-primary" />
          Dashboard
        </h1>
        <p className="text-sm text-muted-foreground mt-1">Your prompt usage at a glance</p>
      </motion.div>

      {loading ? (
        <div className="flex justify-center py-20">
          <div className="animate-spin h-8 w-8 border-2 border-primary border-t-transparent rounded-full" />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {statCards.map((s, i) => (
              <motion.div key={s.label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.1 }}>
                <Card className="bg-card border-border">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                      <s.icon className={`h-4 w-4 ${s.color}`} />
                      {s.label}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-3xl font-bold text-foreground">{s.value}</p>
                  </CardContent>
                </Card>
              </motion.div>
            ))}
          </div>

          <Card className="bg-card border-border">
            <CardHeader>
              <CardTitle className="text-sm font-medium text-muted-foreground">Prompts — Last 7 Days</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={stats.dailyData}>
                    <defs>
                      <linearGradient id="colorCount" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="hsl(174 72% 46%)" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="hsl(174 72% 46%)" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <XAxis dataKey="date" stroke="hsl(215 12% 50%)" fontSize={12} />
                    <YAxis stroke="hsl(215 12% 50%)" fontSize={12} allowDecimals={false} />
                    <Tooltip
                      contentStyle={{ background: "hsl(220 18% 10%)", border: "1px solid hsl(220 14% 18%)", borderRadius: "8px", color: "hsl(210 20% 92%)" }}
                    />
                    <Area type="monotone" dataKey="count" stroke="hsl(174 72% 46%)" fillOpacity={1} fill="url(#colorCount)" strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
};

export default Dashboard;
