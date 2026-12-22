import { Bell } from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useNotificationStore } from "@/stores/notification-store";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { useNavigate } from "react-router-dom";
import { useState } from "react";
import { safeReturnPath } from "@/lib/return-to";

export function NotificationDropdown() {
  const { notifications, unreadCount, markAsRead, markAllRead } =
    useNotificationStore();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  const handleMarkAsRead = (id: string) => {
    markAsRead(id);
    apiClient.put(`/notifications/${id}/read`, { read: true }).catch(() => {
      // Best-effort — local state already reflects "read"; a failed sync here
      // just means it may reappear as unread on next full refresh.
    });
  };

  const handleMarkAllRead = () => {
    markAllRead();
    apiClient.put("/notifications/read-all").catch(() => {});
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative h-10 w-10" aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : "Notifications"}>
          <Bell className="h-5 w-5" />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 h-4 w-4 rounded-full bg-destructive text-destructive-foreground text-xs flex items-center justify-center font-medium">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 max-w-[calc(100vw-1rem)] p-0" align="end" aria-label="Notifications">
        <div className="flex items-center justify-between p-3 border-b border-border">
          <h2 className="font-sans font-semibold text-sm">Notifications</h2>
          {unreadCount > 0 && (
            <button
              onClick={handleMarkAllRead}
              className="min-h-10 px-1 text-xs text-primary hover:underline font-medium"
            >
              Mark all read
            </button>
          )}
        </div>
        <div className="max-h-80 overflow-y-auto">
          {notifications.length === 0 ? (
            <div className="p-6 text-center text-sm text-muted-foreground">
              No notifications yet
            </div>
          ) : (
            notifications.map((n) => (
              <button
                type="button"
                key={n.id}
                onClick={() => {
                  if (!n.read) handleMarkAsRead(n.id);
                  const to = safeReturnPath(n.action_url);
                  if (to) { setOpen(false); navigate(to); }
                }}
                className={cn(
                  "block w-full text-left p-3 border-b border-border cursor-pointer transition-colors hover:bg-muted/50",
                  !n.read && "bg-primary/5"
                )}
              >
                <p className="text-sm font-medium">{n.title}</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {n.message}
                </p>
                {safeReturnPath(n.action_url) && <p className="text-xs text-accent font-semibold mt-1">Open →</p>}
              </button>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
