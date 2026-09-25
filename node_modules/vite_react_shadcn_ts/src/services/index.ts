// Module service layers — all API calls centralized here
import apiClient from "@/lib/api-client";
import type * as API from "@/types/api";

// ---- Dashboard ----
export const dashboardService = {
  getReadinessScore: () => apiClient.get<API.ReadinessScore>("/readiness/score"),
  getReadinessHistory: () => apiClient.get<API.ReadinessHistory>("/readiness/history"),
  getModuleProgress: () => apiClient.get<API.ModuleProgress[]>("/dashboard/modules"),
  getRecentActivity: () => apiClient.get<API.ActivityItem[]>("/dashboard/activity"),
};

// ---- Agent0 ----
export const agent0Service = {
  startSession: () => apiClient.post<API.Agent0Session>("/agent0/start"),
  submitAnswer: (sessionId: string, questionId: number, choiceId: string) =>
    apiClient.post<API.Agent0Session>(`/agent0/${sessionId}/answer`, { question_id: questionId, choice_id: choiceId }),
  getQuestion: (questionNumber: number) => apiClient.get<API.Agent0Question>(`/agent0/questions/${questionNumber}`),
  captureEmail: (sessionId: string, email: string) =>
    apiClient.post<API.Agent0Report>(`/agent0/${sessionId}/report`, { email }),
  getReport: (sessionId: string) => apiClient.get<API.Agent0Report>(`/agent0/report/${sessionId}`),
};

// ---- Deck Studio ----
export const deckService = {
  uploadDeck: (formData: FormData) => apiClient.upload<API.DeckUpload>("/decks/upload", formData),
  getAnalysis: (deckId: string) => apiClient.get<API.DeckAnalysis>(`/decks/${deckId}/analysis`),
  toggleFix: (deckId: string, slideNumber: number, fixId: string, resolved: boolean) =>
    apiClient.put(`/decks/${deckId}/slides/${slideNumber}/fixes/${fixId}`, { resolved }),
  startBuild: (businessType: string, investorType: string) =>
    apiClient.post<API.DeckBuildSession>("/decks/build/start", { business_type: businessType, investor_type: investorType }),
  acceptSlide: (buildId: string, slideNumber: number) =>
    apiClient.post(`/decks/build/${buildId}/slides/${slideNumber}/accept`),
  rejectSlide: (buildId: string, slideNumber: number) =>
    apiClient.post(`/decks/build/${buildId}/slides/${slideNumber}/reject`),
  rewriteSlide: (buildId: string, slideNumber: number, instructions: string) =>
    apiClient.post<API.DeckBuildSlide>(`/decks/build/${buildId}/slides/${slideNumber}/rewrite`, { instructions }),
  exportDeck: (buildId: string) => apiClient.post(`/decks/build/${buildId}/export`),
};

// ---- Simulation ----
export const simulationService = {
  getPersonas: () => apiClient.get<API.SimPersona[]>("/simulation/personas"),
  startSession: (personaId: string) => apiClient.post<API.SimSession>("/simulation/start", { persona_id: personaId }),
  sendMessage: (sessionId: string, content: string) =>
    apiClient.post<API.SimMessage>(`/simulation/${sessionId}/message`, { content }),
  endSession: (sessionId: string) => apiClient.post<API.SimReport>(`/simulation/${sessionId}/end`),
  getReport: (sessionId: string) => apiClient.get<API.SimReport>(`/simulation/${sessionId}/report`),
};

// ---- Voice ----
export const voiceService = {
  startSession: () => apiClient.post<API.VoiceSession>("/voice/start"),
  endSession: (sessionId: string) => apiClient.post<API.VoiceReport>(`/voice/${sessionId}/end`),
  getReport: (sessionId: string) => apiClient.get<API.VoiceReport>(`/voice/${sessionId}/report`),
};

// ---- Video ----
export const videoService = {
  startSession: () => apiClient.post<API.VideoSession>("/video/start"),
  endSession: (sessionId: string) => apiClient.post<API.VideoReport>(`/video/${sessionId}/end`),
  getReport: (sessionId: string) => apiClient.get<API.VideoReport>(`/video/${sessionId}/report`),
};

// ---- Investors ----
export const investorService = {
  getListings: (params: API.InvestorSearchParams) =>
    apiClient.get<API.PaginatedResponse<API.InvestorListing>>("/investors/listings", params as Record<string, string>),
  getRecommendations: () => apiClient.get<API.InvestorListing[]>("/investors/recommendations"),
  getListing: (id: string) => apiClient.get<API.InvestorListing>(`/investors/listings/${id}`),
};

// ---- Advisor ----
export const advisorService = {
  getAdvisors: () => apiClient.get<API.AdvisorProfile[]>("/advisors"),
  getJobs: () => apiClient.get<API.AdvisorJob[]>("/advisor/jobs"),
  getJob: (jobId: string) => apiClient.get<API.AdvisorJob>(`/advisor/jobs/${jobId}`),
  submitRequest: (data: { advisor_id: string; service_type: string; description: string; files: string[] }) =>
    apiClient.post<API.AdvisorJob>("/advisor/request", data),
  acceptJob: (jobId: string, price: number, deadline: string) =>
    apiClient.post(`/advisor/jobs/${jobId}/accept`, { price_usd: price, deadline }),
  declineJob: (jobId: string) => apiClient.post(`/advisor/jobs/${jobId}/decline`),
  deliverJob: (jobId: string, formData: FormData) =>
    apiClient.upload(`/advisor/jobs/${jobId}/deliver`, formData),
  sendMessage: (jobId: string, content: string) =>
    apiClient.post<API.AdvisorMessage>(`/advisor/jobs/${jobId}/messages`, { content }),
  submitApplication: (data: Omit<API.AdvisorApplication, "id" | "status" | "rejection_reason" | "created_at">) =>
    apiClient.post("/advisor/apply", data),
};

// ---- Prompts ----
export const promptService = {
  getPrompts: (category?: string, query?: string) =>
    apiClient.get<API.PaginatedResponse<API.Prompt>>("/prompts", { category, query }),
  getCategories: () => apiClient.get<string[]>("/prompts/categories"),
};

// ---- Admin ----
export const adminService = {
  getStats: () => apiClient.get<API.AdminStats>("/admin/stats"),
  getAdvisorApplications: (status?: string) =>
    apiClient.get<API.AdvisorApplication[]>("/admin/advisor/applications", { status }),
  approveApplication: (id: string) => apiClient.post(`/admin/advisor/applications/${id}/approve`),
  rejectApplication: (id: string, reason: string) =>
    apiClient.post(`/admin/advisor/applications/${id}/reject`, { reason }),
};

// ---- Account ----
export const accountService = {
  getSettings: () => apiClient.get<API.AccountSettings>("/account/settings"),
  updateSettings: (data: Partial<API.AccountSettings>) => apiClient.put("/account/settings", data),
  deleteAccount: () => apiClient.delete("/account/delete"),
};

// ---- Notifications ----
export const notificationService = {
  getNotifications: () => apiClient.get<API.Notification[]>("/notifications"),
  markRead: (id: string) => apiClient.put(`/notifications/${id}/read`),
  markAllRead: () => apiClient.put("/notifications/read-all"),
};
