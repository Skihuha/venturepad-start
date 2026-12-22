import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ShieldAlert, Send, Copy, Check, Info, MessageSquare, Target, Lightbulb, Loader2 } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";

interface ReframerOutput {
  data_backed_reframe: string;
  visionary_reframe: string;
  low_friction_reframe: string;
}

export default function ObjectionPracticeDesk() {
  const [objection, setObjection] = useState("");
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<ReframerOutput | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const { toast } = useToast();

  const handleReframer = async () => {
    if (!objection.trim()) return;
    setLoading(true);
    setResults(null);
    try {
      const data = await apiClient.post<ReframerOutput>("/crm/objection-handler", {
        objection: objection.trim()
      });
      setResults(data);
      toast({
        title: "Analysis complete!",
        description: "Three reframing strategies generated successfully.",
      });
    } catch (err: any) {
      toast({
        title: "Objection Reframer Failed",
        description: err.message || "Failed to generate strategies.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    toast({
      title: "Copied to clipboard",
      description: "Reframe script is ready to use.",
    });
    setTimeout(() => setCopiedKey(null), 2000);
  };

  return (
    <Card className="border border-border/80 bg-card overflow-hidden">
      <CardHeader className="bg-secondary/10 border-b border-border/50 p-4 sm:p-6">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-accent" />
          <CardTitle className="text-lg font-black">Objection Practice Desk</CardTitle>
        </div>
        <CardDescription className="text-xs">
          Got pushback from an investor? Paste it here to generate data-backed, visionary, and low-friction reframing strategies.
        </CardDescription>
      </CardHeader>
      <CardContent className="p-4 sm:p-6 space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Input Panel */}
          <div className="lg:col-span-5 space-y-4">
            <div className="space-y-1">
              <label htmlFor="objection-practice-desk-investor-objection-pushback" className="text-xs font-black uppercase tracking-widest text-muted-foreground">
                Investor Objection / Pushback
              </label>
              <Textarea id="objection-practice-desk-investor-objection-pushback"
                placeholder='"Your check size is too small for our mandate..." or "You do not have enough traction in the East African region..."'
                value={objection}
                onChange={(e) => setObjection(e.target.value)}
                className="h-36 bg-secondary/10 border-border/60 focus-visible:ring-accent text-sm resize-none"
              />
            </div>
            
            <Button
              onClick={handleReframer}
              disabled={loading || !objection.trim()}
              className="w-full h-11 rounded-[8px] font-black text-black bg-accent hover:bg-accent/90 shadow-none"
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Deconstructing...
                </>
              ) : (
                <>
                  <Send className="mr-2 h-4 w-4" />
                  Generate Reframes
                </>
              )}
            </Button>

            <div className="p-3.5 rounded-lg bg-secondary/15 border border-border/40 flex items-start gap-2.5 text-xs text-muted-foreground leading-normal">
              <Info className="h-4 w-4 text-accent shrink-0 mt-0.5" />
              <span>
                Investors raise objections to test your structural thinking, not to dismiss you. A strong reframe moves from defense to a strategic dialogue.
              </span>
            </div>
          </div>

          {/* Output Panel */}
          <div className="lg:col-span-7">
            <AnimatePresence mode="wait">
              {loading ? (
                <motion.div
                  initial={{ opacity: 0, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  className="h-[270px] border border-dashed rounded-[8px] flex flex-col items-center justify-center text-center p-6 bg-card/20 border-border/60"
                >
                  <div className="relative mb-4">
                    <div className="absolute inset-0 h-10 w-10 bg-accent/20 rounded-full animate-ping" />
                    <div className="relative h-10 w-10 bg-accent/10 border border-accent/40 rounded-full flex items-center justify-center text-accent">
                      <MessageSquare className="h-5 w-5 animate-pulse" />
                    </div>
                  </div>
                  <h3 className="font-bold text-sm mb-0.5">Analyzing Objection Thesis</h3>
                  <p className="text-xs text-muted-foreground max-w-xs leading-normal">
                    Consulting Founder DNA, financial vault state, and historical benchmark objection reframes...
                  </p>
                </motion.div>
              ) : results ? (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="space-y-4"
                >
                  {/* Data-Backed */}
                  <Card className="border border-emerald-500/20 bg-emerald-500/[0.01]">
                    <div className="p-4 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <Target className="h-4 w-4 text-emerald-500" />
                          <span className="text-xs font-black text-foreground">Data-Backed Reframe</span>
                        </div>
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => handleCopy(results.data_backed_reframe, "data")}
                          className="h-8 w-8 hover:bg-emerald-500/10 hover:text-emerald-500"
                        >
                          {copiedKey === "data" ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
                        </Button>
                      </div>
                      <p className="text-xs text-muted-foreground leading-relaxed bg-background/60 p-3 rounded border border-border/40 select-all whitespace-pre-wrap">
                        {results.data_backed_reframe}
                      </p>
                    </div>
                  </Card>

                  {/* Visionary */}
                  <Card className="border border-indigo-500/20 bg-indigo-500/[0.01]">
                    <div className="p-4 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <Lightbulb className="h-4 w-4 text-indigo-500" />
                          <span className="text-xs font-black text-foreground">Visionary / Shift Reframe</span>
                        </div>
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => handleCopy(results.visionary_reframe, "vision")}
                          className="h-8 w-8 hover:bg-indigo-500/10 hover:text-indigo-500"
                        >
                          {copiedKey === "vision" ? <Check className="h-4 w-4 text-indigo-500" /> : <Copy className="h-4 w-4" />}
                        </Button>
                      </div>
                      <p className="text-xs text-muted-foreground leading-relaxed bg-background/60 p-3 rounded border border-border/40 select-all whitespace-pre-wrap">
                        {results.visionary_reframe}
                      </p>
                    </div>
                  </Card>

                  {/* Low Friction */}
                  <Card className="border border-brand-500/20 bg-brand-500/[0.01]">
                    <div className="p-4 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <MessageSquare className="h-4 w-4 text-brand-500" />
                          <span className="text-xs font-black text-foreground">Low-Friction Close</span>
                        </div>
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => handleCopy(results.low_friction_reframe, "friction")}
                          className="h-8 w-8 hover:bg-brand-500/10 hover:text-brand-500"
                        >
                          {copiedKey === "friction" ? <Check className="h-4 w-4 text-brand-500" /> : <Copy className="h-4 w-4" />}
                        </Button>
                      </div>
                      <p className="text-xs text-muted-foreground leading-relaxed bg-background/60 p-3 rounded border border-border/40 select-all whitespace-pre-wrap">
                        {results.low_friction_reframe}
                      </p>
                    </div>
                  </Card>
                </motion.div>
              ) : (
                <div className="h-[270px] border border-dashed rounded-[8px] flex flex-col items-center justify-center text-center p-6 bg-secondary/5 border-border/40">
                  <Target className="h-6 w-6 text-muted-foreground/30 mb-2" />
                  <h3 className="font-bold text-xs mb-0.5">Waiting for Objection Input</h3>
                  <p className="text-xs text-muted-foreground max-w-[200px] leading-normal">
                    Enter any pushback or query on the left to see real-time reframing strategies.
                  </p>
                </div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
