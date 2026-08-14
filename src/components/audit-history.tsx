import { useEffect, useState } from "react";
import { ChevronDown, History } from "lucide-react";
import { format } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { fetchAuditHistory, type AuditHistoryRow } from "@/lib/complaint-store";

interface AuditHistoryProps {
  complaintId: string;
  className?: string;
}

const sourceLabel: Record<string, string> = {
  ai: "AI-suggested",
  user: "User-edited",
};

const sourceVariant: Record<string, "default" | "secondary" | "outline" | "destructive"> = {
  ai: "secondary",
  user: "default",
};

function formatValue(value: string | null): string {
  if (value === null || value === undefined || value.trim().length === 0) {
    return "(empty)";
  }
  return value;
}

export function AuditHistory({ complaintId, className }: AuditHistoryProps) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<AuditHistoryRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!complaintId || !open) return;

    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchAuditHistory(complaintId)
      .then((data) => {
        if (!cancelled) setRows(data);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load history");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [complaintId, open]);

  return (
    <Collapsible open={open} onOpenChange={setOpen} className={cn("rounded-md border", className)}>
      <CollapsibleTrigger asChild>
        <Button
          variant="ghost"
          className="flex w-full items-center justify-between px-4 py-2 text-sm font-medium hover:bg-muted/50"
        >
          <span className="flex items-center gap-2">
            <History className="h-4 w-4" />
            History
            {rows.length > 0 && (
              <span className="text-muted-foreground">({rows.length})</span>
            )}
          </span>
          <ChevronDown
            className={cn("h-4 w-4 transition-transform duration-200", open && "rotate-180")}
          />
        </Button>
      </CollapsibleTrigger>

      <CollapsibleContent>
        <div className="border-t px-4 py-3">
          {loading && <p className="text-sm text-muted-foreground">Loading history…</p>}
          {error && <p className="text-sm text-destructive">{error}</p>}
          {!loading && !error && rows.length === 0 && (
            <p className="text-sm text-muted-foreground">No history yet for this complaint.</p>
          )}
          {!loading && !error && rows.length > 0 && (
            <ScrollArea className="h-60">
              <ul className="space-y-3">
                {rows.map((row) => (
                  <li key={row.id} className="text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium capitalize">
                        {row.field_name?.replace(/_/g, " ") ?? "Unknown field"}
                      </span>
                      <Badge variant={sourceVariant[row.changed_by ?? ""] ?? "outline"}>
                        {sourceLabel[row.changed_by ?? ""] ?? row.changed_by ?? "Unknown"}
                      </Badge>
                    </div>
                    <div className="mt-0.5 text-muted-foreground">
                      <span className="line-through decoration-muted-foreground/50">
                        {formatValue(row.old_value)}
                      </span>
                      <span className="mx-1.5">→</span>
                      <span>{formatValue(row.new_value)}</span>
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {format(new Date(row.created_at), "MMM d, yyyy h:mm a")}
                    </div>
                  </li>
                ))}
              </ul>
            </ScrollArea>
          )}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
