import { useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { ComplaintForm } from "@/components/complaint-form";
import { AICopilot } from "@/components/ai-copilot";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import { INITIAL_COMPLAINT, type ComplaintFormState } from "@/types/complaint";
import {
  COMPLAINT_FIELDS,
  commitComplaint,
  type FieldSource,
  type Provenance,
} from "@/lib/complaint-store";

export const Route = createFileRoute("/")({
  component: Home,
  head: () => ({
    meta: [
      { title: "Customer Complaint Intake | QMS" },
      {
        name: "description",
        content:
          "Log and triage customer complaints with AI-assisted extraction and commit records directly to the QMS ledger.",
      },
      { property: "og:title", content: "Customer Complaint Intake | QMS" },
      {
        property: "og:description",
        content:
          "Log and triage customer complaints with AI-assisted extraction and commit records directly to the QMS ledger.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function Home() {
  const [complaint, setComplaint] = useState(INITIAL_COMPLAINT);
  const [committing, setCommitting] = useState(false);
  const [highlightedFields, setHighlightedFields] = useState<
    Set<keyof ComplaintFormState>
  >(new Set());
  const provenance = useRef<Provenance>({});

  const flashHighlight = (field: keyof ComplaintFormState) => {
    setHighlightedFields((current) => {
      const next = new Set(current);
      next.add(field);
      return next;
    });
    setTimeout(() => {
      setHighlightedFields((current) => {
        const next = new Set(current);
        next.delete(field);
        return next;
      });
    }, 1200);
  };

  const applyChange = (next: ComplaintFormState, source: FieldSource) => {
    const prev = complaint;

    for (const field of COMPLAINT_FIELDS) {
      if (prev[field] !== next[field] && next[field].trim().length > 0) {
        provenance.current[field] = source;
        if (source === "ai") {
          flashHighlight(field);
        }
      }
    }

    setComplaint(next);
  };

  const handleSelectField = (field: keyof ComplaintFormState) => {
    flashHighlight(field);
  };

  const handleCommit = async () => {
    setCommitting(true);
    try {
      const id = await commitComplaint(complaint, provenance.current);
      setComplaint((prev) => ({ ...prev, id, status: "committed" }));
      toast.success("Committed to QMS ledger");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Failed to commit complaint"
      );
    } finally {
      setCommitting(false);
    }
  };

  return (
    <main className="h-[calc(100vh-4rem)] w-full p-4">
      <ResizablePanelGroup className="h-full gap-4">
        <ResizablePanel defaultSize={55} minSize={35}>
          <ComplaintForm
            complaint={complaint}
            onChange={(next) => applyChange(next, "user")}
            onSelectField={handleSelectField}
            onCommit={handleCommit}
            committing={committing}
            recentlyUpdated={highlightedFields}
          />
        </ResizablePanel>

        <ResizableHandle withHandle className="bg-border" />

        <ResizablePanel defaultSize={45} minSize={30}>
          <AICopilot
            complaint={complaint}
            onChange={(next) => applyChange(next, "ai")}
          />
        </ResizablePanel>
      </ResizablePanelGroup>
    </main>
  );
}

