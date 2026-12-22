import { OverlayPanel } from "@/components/ui/overlay-panel";
import { openUrl } from "@/lib/safe-url";
import { useState } from "react";
import {
  BookOpen, Heart, Eye, Clock, Search, ExternalLink,
  ArrowLeft, Loader2, Tag, User, Calendar,
} from "@/components/icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const CATEGORIES = [
  { value: "", label: "All Topics" },
  { value: "fundraising", label: "Fundraising" },
  { value: "operations", label: "Operations" },
  { value: "growth", label: "Growth" },
  { value: "legal", label: "Legal" },
  { value: "mindset", label: "Mindset" },
  { value: "general", label: "General" },
];

function ArticleCard({
  article,
  onClick,
  onLike,
}: {
  article: any;
  onClick: () => void;
  onLike: (id: string, liked: boolean) => void;
}) {
  const [likeLoading, setLikeLoading] = useState(false);

  const handleLike = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (article.id.startsWith("fa")) return;
    setLikeLoading(true);
    try {
      await onLike(article.id, article.liked_by_me);
    } finally {
      setLikeLoading(false);
    }
  };

  return (
    <Card
      onClick={onClick}
      className="p-5 cursor-pointer hover:shadow-none hover:border-primary/40 transition-all flex flex-col h-full group"
    >
      {article.image_url && (
        <div className="h-44 rounded-[8px] overflow-hidden mb-4 bg-muted">
          <img
            src={article.image_url}
            alt={article.title}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
            onError={(e) => (e.currentTarget.style.display = "none")}
          />
        </div>
      )}

      <div className="flex items-center gap-2 mb-2 flex-wrap">
        {article.category && article.category !== "general" && (
          <span className="text-xs font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-primary/10 text-primary">
            {article.category}
          </span>
        )}
        {article.is_native && (
          <span className="text-xs font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
            Advisor Post
          </span>
        )}
        {article.is_featured && (
          <span className="text-xs font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-brand-100 text-brand-800">
            Featured
          </span>
        )}
      </div>

      <h2 className="font-sans font-bold text-base leading-snug mb-2 flex-1 line-clamp-3">
        {article.title}
      </h2>

      {article.excerpt && (
        <p className="text-xs text-muted-foreground leading-relaxed mb-3 line-clamp-3">
          {article.excerpt}
        </p>
      )}

      {article.tags?.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-3">
          {article.tags.slice(0, 3).map((tag: string) => (
            <span key={tag} className="px-2 py-0.5 rounded text-xs bg-muted text-muted-foreground font-medium">
              #{tag}
            </span>
          ))}
        </div>
      )}

      <div className="pt-3 border-t flex items-center justify-between mt-auto">
        <div className="text-xs text-muted-foreground">
          {article.posted_by_name && (
            <span className="flex items-center gap-1">
              <User className="h-3 w-3" />
              {article.posted_by_name}
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          {article.read_time_minutes && (
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              <Clock className="h-3 w-3" /> {article.read_time_minutes}m
            </span>
          )}
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <Eye className="h-3 w-3" /> {article.views_count ?? 0}
          </span>
          <button
            onClick={handleLike}
            className={cn(
              "flex items-center justify-center gap-1 text-xs transition-colors min-h-10 min-w-10",
              article.liked_by_me ? "text-red-500" : "text-muted-foreground hover:text-red-400"
            )}
          >
            {likeLoading ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Heart className={cn("h-3 w-3", article.liked_by_me && "fill-red-500")} />
            )}
            {article.likes_count ?? 0}
          </button>
        </div>
      </div>
    </Card>
  );
}

// ── Article reader modal ───────────────────────────────────────────────────────

function ArticleReader({ article, onClose, onLike }: {
  article: any;
  onClose: () => void;
  onLike: (id: string, liked: boolean) => void;
}) {
  const [likeLoading, setLikeLoading] = useState(false);

  const handleLike = async () => {
    if (article.id.startsWith("fa")) return;
    setLikeLoading(true);
    try {
      await onLike(article.id, article.liked_by_me);
    } finally {
      setLikeLoading(false);
    }
  };

  const paragraphs = article.body ? article.body.split("\n").filter(Boolean) : [];

  return (
    <OverlayPanel title={article.title} onClose={() => onClose()}>
      <div className="max-w-3xl w-full mx-auto sm:px-4 sm:py-10">
        <Card className="p-6 md:p-10 space-y-6">
          <div className="flex items-center gap-3">
            <button aria-label="Back to articles"
              onClick={onClose}
              className="h-8 w-8 rounded-lg border flex items-center justify-center hover:bg-muted transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <span className="text-xs text-muted-foreground">Back to Insights</span>
          </div>

          {article.image_url && (
            <div className="h-56 rounded-[8px] overflow-hidden bg-muted">
              <img
                src={article.image_url}
                alt={article.title}
                className="w-full h-full object-cover"
                onError={(e) => (e.currentTarget.style.display = "none")}
              />
            </div>
          )}

          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {article.category && (
                <span className="text-xs font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-primary/10 text-primary">
                  {article.category}
                </span>
              )}
              {article.is_native && (
                <span className="text-xs font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                  Advisor Post
                </span>
              )}
            </div>

            <h1 className="font-sans text-2xl md:text-3xl font-bold leading-tight">
              {article.title}
            </h1>

            <div className="flex items-center gap-4 flex-wrap text-xs text-muted-foreground">
              {article.posted_by_name && (
                <span className="flex items-center gap-1 font-medium text-foreground">
                  <User className="h-3.5 w-3.5" /> {article.posted_by_name}
                </span>
              )}
              {article.read_time_minutes && (
                <span className="flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" /> {article.read_time_minutes} min read
                </span>
              )}
              <span className="flex items-center gap-1">
                <Eye className="h-3.5 w-3.5" /> {article.views_count ?? 0} views
              </span>
            </div>
          </div>

          {/* Body or excerpt */}
          <div className="prose prose-sm dark:prose-invert max-w-none">
            {paragraphs.length > 0 ? (
              paragraphs.map((p: string, i: number) => (
                <p key={i} className="text-sm leading-relaxed text-foreground mb-4">{p}</p>
              ))
            ) : article.excerpt ? (
              <p className="text-base leading-relaxed text-foreground italic">{article.excerpt}</p>
            ) : null}
          </div>

          {/* Tags */}
          {article.tags?.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-4 border-t">
              {article.tags.map((tag: string) => (
                <span key={tag} className="px-3 py-1 rounded-full text-xs bg-muted text-muted-foreground font-medium">
                  #{tag}
                </span>
              ))}
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-between pt-4 border-t">
            <Button
              variant={article.liked_by_me ? "default" : "outline"}
              size="sm"
              className="gap-2"
              onClick={handleLike}
              disabled={likeLoading || article.id.startsWith("fa")}
            >
              {likeLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Heart className={cn("h-4 w-4", article.liked_by_me && "fill-current")} />
              )}
              {article.liked_by_me ? "Liked" : "Like"} · {article.likes_count ?? 0}
            </Button>

            {article.url && !article.is_native && (
              <Button
                variant="outline"
                size="sm"
                className="gap-2"
                onClick={() => openUrl(article.url)}
              >
                <ExternalLink className="h-3.5 w-3.5" /> Read Original
              </Button>
            )}
          </div>
        </Card>
      </div>
    </OverlayPanel>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function AdvisorInsightsPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [selectedArticle, setSelectedArticle] = useState<any>(null);

  const { data: rawData, isLoading } = useQuery({
    queryKey: ["articles", category],
    queryFn: () =>
      apiClient.get<any>(`/articles${category ? `?category=${category}` : ""}`),
    staleTime: 60_000,
  });

  const articles: any[] = rawData?.articles || [];

  const filtered = articles.filter((a: any) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      a.title?.toLowerCase().includes(q) ||
      a.excerpt?.toLowerCase().includes(q) ||
      a.posted_by_name?.toLowerCase().includes(q) ||
      a.tags?.some((t: string) => t.toLowerCase().includes(q))
    );
  });

  const handleLike = async (articleId: string, currentlyLiked: boolean) => {
    try {
      const res = await apiClient.post<any>(`/articles/${articleId}/like`, {});
      // Optimistically update cache
      queryClient.setQueryData(["articles", category], (old: any) => {
        if (!old?.articles) return old;
        return {
          ...old,
          articles: old.articles.map((a: any) =>
            a.id === articleId
              ? { ...a, liked_by_me: res.liked, likes_count: res.likes_count }
              : a
          ),
        };
      });
      // Update selected article if open
      if (selectedArticle?.id === articleId) {
        setSelectedArticle((prev: any) => ({
          ...prev,
          liked_by_me: res.liked,
          likes_count: res.likes_count,
        }));
      }
    } catch {
      toast({ title: "Failed to like article", variant: "destructive" });
    }
  };

  const openArticle = async (article: any) => {
    setSelectedArticle(article);
    // Fetch full article to get body + increment views
    if (!article.id.startsWith("fa")) {
      try {
        const full = await apiClient.get<any>(`/articles/${article.id}`);
        setSelectedArticle(full);
      } catch {
        // keep the preview version
      }
    }
  };

  return (
    <div className="max-w-5xl mx-auto w-full space-y-6 animate-fade-in py-4 pb-12">
      {/* Header */}
      <div className="flex items-center gap-3 mb-1">
        <div className="h-10 w-10 rounded-[8px] bg-primary/10 flex items-center justify-center">
          <BookOpen className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h1 className="font-sans text-3xl font-bold">Advisor Insights</h1>
          <p className="text-muted-foreground text-sm">Expert posts, curated articles, and founder wisdom.</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by title, author, or tag..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-10 h-11"
          />
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1 md:pb-0 shrink-0">
          {CATEGORIES.map((c) => (
            <button aria-pressed={category === c.value}
              key={c.value}
              onClick={() => setCategory(c.value)}
              className={cn(
                "px-4 py-2 rounded-lg text-xs font-semibold border whitespace-nowrap transition-all",
                category === c.value
                  ? "bg-primary text-primary-foreground border-primary"
                  : "bg-card border-border hover:border-primary/40 text-muted-foreground"
              )}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {!isLoading && (
        <p className="text-sm text-muted-foreground">
          {filtered.length} article{filtered.length !== 1 ? "s" : ""}
          {search ? ` matching "${search}"` : ""}
          {category ? ` in ${category}` : ""}
        </p>
      )}

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {Array.from({ length: 6 }).map((_, i) => (
            <Card key={i} className="animate-pulse h-64 p-5" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <BookOpen className="h-10 w-10 text-muted-foreground mx-auto mb-3 opacity-30" />
          <h2 className="font-semibold text-base mb-1">No articles found</h2>
          <p className="text-muted-foreground text-sm">Try a different search or category.</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((article: any) => (
            <ArticleCard
              key={article.id}
              article={article}
              onClick={() => openArticle(article)}
              onLike={handleLike}
            />
          ))}
        </div>
      )}

      {selectedArticle && (
        <ArticleReader
          article={selectedArticle}
          onClose={() => setSelectedArticle(null)}
          onLike={handleLike}
        />
      )}
    </div>
  );
}
