import { OverlayPanel } from "@/components/ui/overlay-panel";
import { safeUrl } from "@/lib/safe-url";
import { useState, useRef } from "react";
import { UserCheck, Briefcase, Star, Clock, ArrowRight, MessageSquare, Paperclip, Send, FileText, CheckCircle, BarChart3, Loader2 } from "@/components/icons";
import { useAuthStore } from "@/stores/auth-store";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/components/ui/use-toast";

export default function AdvisorDashboardPage() {
  const user = useAuthStore((s) => s.user);
  const [activeJob, setActiveJob] = useState<any>(null);
  const [requestModal, setRequestModal] = useState<any>(null); // holds advisor obj if open
  const [formData, setFormData] = useState({ description: "", fileUrl: "" });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  const { data: advisorsRaw, isLoading: advisorsLoading } = useQuery({ queryKey: ["advisors"], queryFn: () => apiClient.get<any>("/advisor/directory") });
  // The directory route returns { advisors: [...] }; accept a bare list too.
  // (Treating the object as a list crashed the page right after it loaded.)
  const advisors: any[] = Array.isArray(advisorsRaw) ? advisorsRaw : Array.isArray(advisorsRaw?.advisors) ? advisorsRaw.advisors : [];

  const { data: jobsRaw, refetch: refetchJobs } = useQuery({ queryKey: ["advisorJobs"], queryFn: () => apiClient.get<any>("/advisor/jobs") });
  const jobs: any[] = Array.isArray(jobsRaw) ? jobsRaw : Array.isArray(jobsRaw?.jobs) ? jobsRaw.jobs : [];

  const handleRequestSubmit = async () => {
    if (!formData.description) return toast({ title: "Incomplete Request", description: "Please describe what you need.", variant: "destructive" });
    setIsSubmitting(true);
    try {
      await apiClient.post(`/advisor/jobs/${requestModal.id}`, {
        service_type: "Review",
        description: formData.description,
      });
      toast({ title: "Request Submitted", description: "Your workspace has been created." });
      setRequestModal(null);
      refetchJobs();
    } catch(err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsSubmitting(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("job_id", activeJob.id);
      toast({ title: "Uploading attachment..." });
      const res = await apiClient.upload<any>("/advisor/upload", fd);
      
      // Auto-send uploaded file as a message
      const msgRes = await apiClient.post<any>(`/advisor/jobs/${activeJob.id}/message`, { content: "I've uploaded a new document.", file_url: res.file_url });
      setActiveJob({ ...activeJob, messages: [...(activeJob.messages ?? []), ...(msgRes?.new_messages ?? [])] });
      toast({ title: "File uploaded successfully" });
    } catch(err: any) {
      toast({ title: "Upload failed", variant: "destructive" });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendMessage = async () => {
    if (!chatInput.trim()) return;
    const msg = chatInput;
    setChatInput("");
    setIsSubmitting(true);
    try {
      const msgRes = await apiClient.post<any>(`/advisor/jobs/${activeJob.id}/message`, { content: msg });
      setActiveJob({ ...activeJob, messages: [...(activeJob.messages ?? []), ...(msgRes?.new_messages ?? [])] });
    } catch(err: any) {
      toast({ title: "Failed to send message", variant: "destructive" });
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderActiveWorkspace = () => (
    <div className="space-y-6 animate-fade-in">
      <Button variant="ghost" onClick={() => setActiveJob(null)} className="mb-2">← Back to Requests</Button>
      <div className="flex justify-between items-center bg-card p-6 rounded-[8px] border shadow-sm">
        <div>
          <h2 className="font-sans font-bold text-2xl">{activeJob.service_type}</h2>
          <p className="text-muted-foreground flex items-center gap-2 mt-1">
            Advisor: <span className="font-semibold text-primary">{advisors?.find((a:any) => a.id === activeJob.advisor_id)?.full_name || "Assigned Advisor"}</span>
            <span className="bg-primary/10 text-primary px-2 py-0.5 rounded text-xs uppercase font-bold tracking-wider">{activeJob.status}</span>
          </p>
        </div>
        <div className="text-right">
          <p className="text-sm text-muted-foreground uppercase tracking-wider font-semibold">Project Deadline</p>
          <p className="font-bold text-lg">{new Date(activeJob.deadline).toLocaleDateString() === 'Invalid Date' ? activeJob.deadline : new Date(activeJob.deadline).toLocaleDateString()}</p>
        </div>
      </div>

      <div className="bg-muted/30 p-6 rounded-[8px] border h-[50vh] flex flex-col">
        <div className="flex-1 overflow-y-auto space-y-4 pr-2">
          {(activeJob.messages ?? []).map((m: any, i: number) => (
             <div key={i} className={`flex ${m.role === "founder" ? "justify-end" : "justify-start"}`}>
               <div className={`max-w-[75%] rounded-[8px] p-4 ${m.role === "founder" ? "bg-primary text-primary-foreground rounded-br-sm" : "bg-card border shadow-sm rounded-bl-sm"}`}>
                 <div className="flex justify-between items-end mb-1">
                   <span className="text-xs opacity-70 font-semibold uppercase">{m.role}</span>
                   <span className="text-xs opacity-70 ml-4">{m.timestamp}</span>
                 </div>
                 <p className="whitespace-pre-wrap">{m.content}</p>
                 {m.file_url && (
                   <a href={safeUrl(m.file_url)} target="_blank" rel="noopener noreferrer" className="mt-3 p-3 bg-black/10 dark:bg-white/10 rounded flex items-center gap-3 hover:bg-black/20 transition-colors">
                     <FileText className="h-6 w-6" />
                     <div className="flex-1 overflow-hidden">
                       <p className="text-sm font-bold truncate">Attachment</p>
                       <p className="text-xs opacity-80">Click to view/download securely</p>
                     </div>
                   </a>
                 )}
               </div>
             </div>
          ))}
          {isSubmitting && <div className="text-muted-foreground text-sm flex gap-2 items-center"><Loader2 className="h-4 w-4 animate-spin"/> Processing...</div>}
        </div>
        
        <div className="mt-4 pt-4 border-t flex gap-2">
           <input type="file" className="hidden" ref={fileInputRef} onChange={handleFileUpload} />
           <Button aria-label="Attach a file" variant="outline" size="icon" className="h-12 w-12 shrink-0" onClick={() => fileInputRef.current?.click()}>
             <Paperclip className="h-5 w-5" />
           </Button>
           <Input 
              value={chatInput} 
              onChange={e => setChatInput(e.target.value)} 
              onKeyDown={e => e.key === 'Enter' && handleSendMessage()}
              placeholder="Type a message to your advisor..." 
              className="h-12 flex-1"
              disabled={isSubmitting}
           />
           <Button aria-label="Send message" className="h-12 w-12 shrink-0" size="icon" onClick={handleSendMessage} disabled={isSubmitting || !chatInput.trim()}>
             <Send className="h-5 w-5" />
           </Button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="max-w-6xl mx-auto space-y-8 animate-fade-in pb-12">
      {!activeJob && (
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="font-sans text-3xl font-bold">Expert Advisor Portal</h1>
            <p className="text-muted-foreground mt-1 text-lg">Secure expert human review, inline presentation feedback, and strategic guidance.</p>
          </div>
          <div className="flex gap-2 shrink-0">
            {user?.role === "advisor" ? (
              <Button variant="default" onClick={() => window.location.href='/advisor/panel'} className="gap-2">
                <BarChart3 className="h-4 w-4" /> My Panel
              </Button>
            ) : (
              <Button variant="outline" onClick={() => window.location.href='/advisor/apply'} className="gap-2 border-primary/20 hover:bg-primary/5">
                Become an Advisor <ArrowRight className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>
      )}

      {activeJob ? renderActiveWorkspace() : (
        <Tabs defaultValue="browse" className="w-full">
          <TabsList className="h-14 w-full md:w-auto px-2">
            <TabsTrigger value="browse" className="text-base px-6">Available Experts</TabsTrigger>
            <TabsTrigger value="jobs" className="text-base px-6">My Active Requests {jobs?.length ? `(${jobs.length})` : ''}</TabsTrigger>
          </TabsList>

          <TabsContent value="browse" className="mt-8">
            {advisorsLoading ? (
              <div className="flex items-center justify-center py-16 text-muted-foreground gap-2">
                <Loader2 className="h-5 w-5 animate-spin" /> Loading advisors...
              </div>
            ) : advisors.length === 0 ? (
              <div className="flex flex-col items-center justify-center text-center py-16 px-6 rounded-[16px] border border-dashed border-border/60 bg-muted/20">
                <UserCheck className="h-10 w-10 text-muted-foreground/50 mb-3" />
                <p className="font-semibold text-foreground">No advisors available yet</p>
                <p className="text-sm text-muted-foreground max-w-sm mt-1">
                  We're onboarding verified advisors — check back soon.
                </p>
              </div>
            ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {advisors.map((adv: any) => (
                  <Card key={adv.id} className="p-6 flex flex-col h-full bg-card hover:shadow-none transition-all border-border">
                    <div className="flex gap-4 items-start mb-4">
                      <img src={adv.avatar_url} alt={adv.full_name} className="h-16 w-16 rounded-full bg-muted object-cover border-2 border-primary/20" />
                      <div>
                        <h2 className="font-sans font-bold text-lg leading-tight">{adv.full_name}</h2>
                        <div className="flex items-center gap-1 text-brand-500 mt-1 text-sm font-semibold">
                          <Star className="h-4 w-4 fill-brand-500" /> {adv.rating} ({adv.jobs_completed} reviews)
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1 mb-4">
                      {(adv.expertise_areas ?? []).map((ex: string) => <span key={ex} className="px-2 py-0.5 rounded text-xs uppercase font-bold tracking-wider bg-primary/10 text-primary">{ex}</span>)}
                    </div>
                    <p className="text-sm text-muted-foreground flex-1 mb-6 leading-relaxed bg-muted/30 p-3 rounded-lg border">"{adv.bio}"</p>
                    <div className="flex items-center justify-between border-t pt-4 mt-auto">
                      <div>
                        <p className="text-xs text-muted-foreground uppercase font-semibold">Review Rate</p>
                        <p className="font-bold text-lg">{adv.review_price_usd ? `$${adv.review_price_usd}` : "Not set yet"}</p>
                      </div>
                      <Button className="shadow-none" onClick={() => setRequestModal(adv)}>Request Review</Button>
                    </div>
                  </Card>
                ))}
            </div>
            )}
          </TabsContent>

          <TabsContent value="jobs" className="mt-8">
            {!jobs?.length ? (
              <div className="text-center py-12 text-muted-foreground border-2 border-dashed rounded-[8px]">
                 <Briefcase className="h-10 w-10 mx-auto mb-2 opacity-50" />
                 <h2 className="font-bold text-lg mb-1">No active requests</h2>
                 <p className="text-sm border-dashed">Browse experts and submit a pitch deck or financial model for review.</p>
              </div>
            ) : (
              <div className="space-y-4">
                 {jobs.map((job: any) => (
                   <Card key={job.id} className="relative focus-within:ring-2 focus-within:ring-ring p-6 hover:border-primary/50 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-4 group">
                     <div className="flex items-start gap-4">
                       <div className="h-12 w-12 rounded-[8px] bg-primary/10 flex items-center justify-center font-bold text-primary group-hover:scale-110 transition-transform">
                         <MessageSquare className="h-6 w-6" />
                       </div>
                       <div>
                         <div className="flex items-center gap-2 mb-1">
                           <h2 className="font-sans font-bold text-lg"><button type="button" className="text-left outline-none after:absolute after:inset-0" onClick={() => setActiveJob(job)}>{job.service_type}</button></h2>
                           <span className="bg-primary text-primary-foreground px-2 py-0.5 rounded text-xs uppercase font-bold tracking-wider">{job.status}</span>
                         </div>
                         <p className="text-sm text-muted-foreground line-clamp-1">{job.description}</p>
                         <p className="text-xs text-muted-foreground mt-2 font-semibold">Expert: {advisors?.find((a:any) => a.id === job.advisor_id)?.full_name || job.advisor_id}</p>
                       </div>
                     </div>
                     <div className="flex items-center gap-6 shrink-0 md:text-right">
                       <div className="hidden sm:block">
                         <p className="text-xs text-muted-foreground uppercase font-semibold">Last Activity</p>
                         <p className="text-sm font-medium">{job.messages.length > 0 ? job.messages[job.messages.length-1].timestamp : job.created_at}</p>
                       </div>
                       <Button variant="secondary" className="w-full md:w-auto">Open Workspace</Button>
                     </div>
                   </Card>
                 ))}
              </div>
            )}
          </TabsContent>
        </Tabs>
      )}

      {/* Submission Modal */ }
      {requestModal && (
        <OverlayPanel title={`Request ${requestModal.full_name}`} onClose={() => { if (!isSubmitting) setRequestModal(null); }}>
          <Card className="max-w-md w-full p-6 shadow-none">
            <h2 className="font-sans font-bold text-2xl mb-2">Request {requestModal.full_name}</h2>
            <p className="text-muted-foreground text-sm mb-6 border-b pb-4">Provide detailed instructions. You can attach initial documents in the workspace once the request is created.</p>
            
            <div className="space-y-4 mb-6">
              <div className="space-y-2">
                <Label htmlFor="advisor-dashboard-what-do-you-need-reviewed">What do you need reviewed?</Label>
                <Textarea id="advisor-dashboard-what-do-you-need-reviewed" 
                  placeholder="e.g. My B2B SaaS pitch deck. Specifically look at the TAM slide calculation..." 
                  rows={4} 
                  value={formData.description}
                  onChange={e => setFormData({...formData, description: e.target.value})}
                />
              </div>
            </div>
            
            <div className="flex gap-3 justify-end">
              <Button variant="outline" onClick={() => setRequestModal(null)} disabled={isSubmitting}>Cancel</Button>
              <Button onClick={handleRequestSubmit} disabled={isSubmitting} className="gap-2">
                {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin"/> : <Send className="h-4 w-4"/>} 
                Create Workspace
              </Button>
            </div>
          </Card>
        </OverlayPanel>
      )}
    </div>
  );
}
