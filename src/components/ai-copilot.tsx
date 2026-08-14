import { useEffect, useRef, useState } from "react";
import {
  AlertCircleIcon,
  CheckIcon,
  FileTextIcon,
  Loader2Icon,
  PaperclipIcon,
  SendIcon,
  XIcon,
} from "lucide-react";
import type { ChatStatus } from "ai";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Conversation,
  ConversationContent,
} from "@/components/ai-elements/conversation";
import {
  Message,
  MessageContent,
  MessageResponse,
} from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputButton,
  PromptInputFooter,
  PromptInputMessage,
  PromptInputSubmit,
  PromptInputTextarea,
  usePromptInputAttachments,
} from "@/components/ai-elements/prompt-input";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { cn } from "@/lib/utils";
import { useServerFn } from "@tanstack/react-start";
import {
  COMPLAINT_FIELDS,
  ensureComplaint,
  rowToState,
  saveChatMessage,
  uploadSourceFile,
} from "@/lib/complaint-store";
import { chatPatch, extractComplaint } from "@/lib/complaint-ai.functions";
import type { ComplaintFormState } from "@/types/complaint";

function hasContent(complaint: ComplaintFormState) {
  return COMPLAINT_FIELDS.some((field) => complaint[field].trim().length > 0);
}

function currentFields(complaint: ComplaintFormState) {
  const out: Record<string, string> = {};
  for (const field of COMPLAINT_FIELDS) {
    if (complaint[field].trim().length > 0) out[field] = complaint[field].trim();
  }
  return out;
}

async function toBase64(attachment: { url?: string }) {
  if (!attachment.url) return undefined;
  if (attachment.url.startsWith("data:")) return attachment.url;
  const blob = await (await fetch(attachment.url)).blob();
  if (blob.size > 8 * 1024 * 1024) {
    throw new Error(
      "that PDF is larger than 8 MB, which is too big to send for analysis. Please upload a smaller or compressed copy"
    );
  }
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read the attached file"));
    reader.readAsDataURL(blob);
  });
}

async function toBlob(attachment: { url?: string }) {
  if (!attachment.url) return undefined;
  return await (await fetch(attachment.url)).blob();
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  attachmentName?: string;
  attachmentType?: string;
  attachmentSize?: number;
  attachmentState?: "uploading" | "done";
  isError?: boolean;
}

interface AICopilotProps {
  complaint: ComplaintFormState;
  onChange: (complaint: ComplaintFormState) => void;
  className?: string;
}

const PDF_STAGES = [
  "Reading PDF document...",
  "Parsing document text...",
  "Mapping fields to complaint schema...",
  "Running risk assessment...",
] as const;

const TEXT_STAGES = [
  "Reading complaint text...",
  "Mapping fields to complaint schema...",
  "Running risk assessment...",
] as const;

const PATCH_STAGES = ["Reviewing your message...", "Updating the record..."] as const;

export function AICopilot({ complaint, onChange, className }: AICopilotProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      content:
        "Hello — I'm your complaint co-pilot. Paste a customer email, describe the issue, or upload a complaint PDF and I'll help populate the form.",
    },
  ]);
  const [status, setStatus] = useState<ChatStatus | undefined>(undefined);
  const [stage, setStage] = useState<string | undefined>(undefined);
  const [stageSteps, setStageSteps] = useState<readonly string[]>([]);
  const [stageIndex, setStageIndex] = useState(0);
  const stageTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stageDeadline = useRef<number>(0);
  const extract = useServerFn(extractComplaint);
  const patch = useServerFn(chatPatch);

  const stopStages = () => {
    if (stageTimer.current) clearInterval(stageTimer.current);
    stageTimer.current = null;
  };

  const runStages = (steps: readonly string[], intervalMs = 1400) => {
    stopStages();
    setStageSteps(steps);
    setStageIndex(0);
    setStage(steps[0]);
    stageDeadline.current = Date.now() + steps.length * intervalMs;
    stageTimer.current = setInterval(() => {
      setStageIndex((prev) => {
        const next = Math.min(prev + 1, steps.length - 1);
        setStage(steps[next]);
        if (next === steps.length - 1) stopStages();
        return next;
      });
    }, intervalMs);
  };

  // Extraction is a single request/response, so the stages are paced on the
  // client; this makes sure the last stage stays visible before the result.
  const settleStages = async () => {
    const remaining = stageDeadline.current - Date.now();
    if (remaining > 0) await new Promise((r) => setTimeout(r, remaining));
  };

  useEffect(() => stopStages, []);

  const addMessage = (message: ChatMessage) => {
    setMessages((prev) => [...prev, message]);
  };

  const updateMessage = (id: string, changes: Partial<ChatMessage>) => {
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, ...changes } : m)));
  };

  const runTurn = async ({ text, files }: PromptInputMessage) => {
    const trimmed = text.trim();
    const attachment = files[0];
    console.info("[copilot] submit", {
      hasText: trimmed.length > 0,
      fileCount: files.length,
      filename: attachment?.filename,
    });
    if (!trimmed && !attachment) return;

    setStatus("submitted");
    const userContent = trimmed || "Uploaded PDF for review";
    const userMessageId = crypto.randomUUID();

    addMessage({
      id: userMessageId,
      role: "user",
      content: userContent,
      ...(attachment?.filename ? { attachmentName: attachment.filename } : {}),
      ...(attachment?.mediaType ? { attachmentType: attachment.mediaType } : {}),
      ...(attachment ? { attachmentState: "uploading" as const } : {}),
    });
    if (attachment) {
      runStages(PDF_STAGES);
    }

    let threadId = complaint.id;
    let response = "";
    let failed = false;

    try {
      threadId = await ensureComplaint(complaint);
      if (threadId !== complaint.id) onChange({ ...complaint, id: threadId });

      await saveChatMessage(
        threadId,
        "user",
        attachment?.filename ? `${userContent}\n[attachment: ${attachment.filename}]` : userContent
      );

      setStatus("streaming");

      const isExtraction = Boolean(attachment) || !hasContent(complaint);
      let result: { record: Record<string, unknown>; message: string };

      if (isExtraction) {
        const pdfBase64 = attachment ? await toBase64(attachment) : undefined;

        if (attachment) {
          try {
            const blob = await toBlob(attachment);
            if (blob) {
              updateMessage(userMessageId, { attachmentSize: blob.size });
              await uploadSourceFile(threadId, blob, attachment.filename ?? "complaint.pdf");
            }
          } catch (uploadError) {
            console.error("Could not archive the source document", uploadError);
          }
          updateMessage(userMessageId, { attachmentState: "done" });
        } else {
          runStages(TEXT_STAGES);
        }

        result = (await extract({
          data: {
            complaint_id: threadId,
            ...(trimmed ? { text: trimmed } : {}),
            ...(pdfBase64 ? { pdf_base64: pdfBase64 } : {}),
            ...(attachment?.filename ? { filename: attachment.filename } : {}),
          },
        })) as { record: Record<string, unknown>; message: string };
      } else {
        runStages(PATCH_STAGES, 1500);
        result = (await patch({
          data: {
            complaint_id: threadId,
            message: trimmed,
            current: currentFields(complaint),
          },
        })) as { record: Record<string, unknown>; message: string };
      }

      onChange(rowToState(result.record));
      await settleStages();
      response = attachment
        ? `**PDF analysis complete.** I've extracted the complaint details from **${
            attachment.filename ?? "the uploaded PDF"
          }** and populated the form.\n\n${result.message}`
        : result.message;
    } catch (error) {
      failed = true;
      updateMessage(userMessageId, { attachmentState: "done" });
      response = `**Couldn't process that.** ${
        error instanceof Error ? error.message : "The AI request failed unexpectedly"
      }. You can retry, paste the complaint text instead, or upload a smaller/clearer PDF.`;
    } finally {
      stopStages();
      setStatus(undefined);
      setStage(undefined);
      setStageSteps([]);
      setStageIndex(0);
    }

    addMessage({
      id: crypto.randomUUID(),
      role: "assistant",
      content: response,
      ...(failed ? { isError: true } : {}),
    });

    if (threadId) {
      try {
        await saveChatMessage(threadId, "assistant", response);
      } catch {
        /* chat persistence is best-effort */
      }
    }
  };

  const handleSubmit = (message: PromptInputMessage) => {
    void runTurn(message);
  };

  return (
    <Card className={cn("flex h-full flex-col overflow-hidden", className)}>
      <CardHeader className="shrink-0">
        <CardTitle className="text-lg">AI Copilot</CardTitle>
      </CardHeader>

      <CardContent className="flex-1 overflow-hidden p-0">
        <Conversation className="h-full">
          <ConversationContent className="px-6 py-4">
            {messages.map((message) => (
              <Message
                key={message.id}
                from={message.role}
                className={message.role === "user" ? "is-user" : "is-assistant"}
              >
                <MessageContent
                  className={cn(
                    "max-w-[85%] rounded-2xl px-4 py-2.5",
                    "group-[.is-user]:!bg-chat-user group-[.is-user]:!text-chat-user-foreground",
                    "group-[.is-assistant]:!bg-chat-assistant group-[.is-assistant]:!text-chat-assistant-foreground",
                    message.isError && "!bg-destructive/10 !text-foreground ring-1 ring-destructive/30"
                  )}
                >
                  {message.isError && (
                    <div className="mb-1 flex items-center gap-2 text-destructive">
                      <AlertCircleIcon className="h-4 w-4" />
                      <span className="text-xs font-semibold uppercase tracking-wide">Error</span>
                    </div>
                  )}
                  {message.attachmentName && (
                    <div className="mb-2 flex items-center gap-3 rounded-xl border border-current/20 bg-background/15 px-3 py-2">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-background/25">
                        {message.attachmentState === "uploading" ? (
                          <Loader2Icon className="h-5 w-5 animate-spin" />
                        ) : (
                          <FileTextIcon className="h-5 w-5" />
                        )}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">
                          {message.attachmentName}
                        </span>
                        <span className="block text-xs opacity-80">
                          {[
                            message.attachmentType === "application/pdf" ||
                            message.attachmentName.toLowerCase().endsWith(".pdf")
                              ? "PDF document"
                              : (message.attachmentType ?? "Document"),
                            message.attachmentSize ? formatBytes(message.attachmentSize) : null,
                            message.attachmentState === "uploading" ? "Uploading..." : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>
                    </div>
                  )}
                  <MessageResponse>{message.content}</MessageResponse>
                </MessageContent>
              </Message>
            ))}
            {status && (
              <Message from="assistant" className="is-assistant">
                <MessageContent className="group-[.is-assistant]:!bg-chat-assistant group-[.is-assistant]:!text-chat-assistant-foreground max-w-[85%] rounded-2xl px-4 py-2.5">
                  <span className="flex flex-col gap-2">
                    <span className="flex items-center gap-2">
                      <Loader2Icon className="h-4 w-4 animate-spin opacity-70" />
                      <Shimmer>{stage ?? "Thinking..."}</Shimmer>
                    </span>
                    {stageSteps.length > 0 && (
                      <span className="block">
                        <span className="block h-1.5 w-48 overflow-hidden rounded-full bg-foreground/10">
                          <span
                            className="block h-full rounded-full bg-primary transition-all duration-500"
                            style={{
                              width: `${((stageIndex + 1) / stageSteps.length) * 100}%`,
                            }}
                          />
                        </span>
                        <span className="mt-1 block text-[11px] opacity-70">
                          Step {stageIndex + 1} of {stageSteps.length}
                        </span>
                        <span className="mt-2 block space-y-1">
                          {stageSteps.map((step, i) => (
                            <span
                              key={step}
                              className={cn(
                                "flex items-center gap-2 text-[11px]",
                                i < stageIndex && "opacity-50 line-through",
                                i === stageIndex ? "opacity-100 font-medium" : "opacity-60"
                              )}
                            >
                              {i < stageIndex ? (
                                <CheckIcon className="h-3 w-3" />
                              ) : i === stageIndex ? (
                                <Loader2Icon className="h-3 w-3 animate-spin" />
                              ) : (
                                <span className="h-3 w-3 rounded-full border border-current/40" />
                              )}
                              {step}
                            </span>
                          ))}
                        </span>
                      </span>
                    )}
                  </span>
                </MessageContent>
              </Message>
            )}
          </ConversationContent>
        </Conversation>
      </CardContent>

      <CardFooter className="shrink-0 border-t bg-muted/30 px-4 py-3">
        <PromptInput
          onSubmit={handleSubmit}
          className="w-full"
          accept="application/pdf"
          multiple={false}
        >
          <PromptInputTextarea
            placeholder="Describe the complaint or attach a PDF..."
            className="min-h-[60px] bg-background"
            disabled={!!status}
          />
          <PendingAttachments />
          <PromptInputFooter className="mt-2 justify-between">
            <PromptInputAttachmentsButton disabled={!!status} />
            <PromptInputSubmit {...(status ? { status } : {})} disabled={!!status}>
              <SendIcon className="h-4 w-4" />
            </PromptInputSubmit>
          </PromptInputFooter>
        </PromptInput>
      </CardFooter>
    </Card>
  );
}

function PromptInputAttachmentsButton({ disabled }: { disabled?: boolean }) {
  const attachments = usePromptInputAttachments();
  return (
    <PromptInputButton
      type="button"
      aria-label="Attach PDF"
      onClick={() => attachments?.openFileDialog()}
      disabled={disabled}
      tooltip="Attach PDF"
    >
      <PaperclipIcon className="h-4 w-4" />
    </PromptInputButton>
  );
}

function PendingAttachments() {
  const attachments = usePromptInputAttachments();
  const files = attachments?.files ?? [];
  if (files.length === 0) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {files.map((file) => (
        <span
          key={file.id}
          className="flex max-w-full items-center gap-2 rounded-lg border bg-background px-2.5 py-1.5 text-xs"
        >
          <FileTextIcon className="h-4 w-4 shrink-0 text-primary" />
          <span className="truncate font-medium">{file.filename ?? "Attached file"}</span>
          <span className="opacity-60">Ready — press send to analyze</span>
          <button
            type="button"
            aria-label="Remove attachment"
            className="rounded p-0.5 opacity-60 hover:opacity-100"
            onClick={() => attachments?.remove(file.id)}
          >
            <XIcon className="h-3.5 w-3.5" />
          </button>
        </span>
      ))}
    </div>
  );
}
