import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const ExtractInput = z.object({
  complaint_id: z.string().uuid(),
  text: z.string().optional(),
  pdf_base64: z.string().optional(),
  filename: z.string().optional(),
});

const ChatPatchInput = z.object({
  complaint_id: z.string().uuid(),
  message: z.string().min(1),
  current: z.record(z.string(), z.string()),
});

/** Extracts complaint fields from text or a PDF, assesses risk, persists, and audits as 'ai'. */
export const extractComplaint = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => ExtractInput.parse(input))
  .handler(async ({ data }) => {
    const { extractFields, assessRisk, persist } = await import("./complaint-ai.server");

    const extracted = await extractFields({
      ...(data.text ? { text: data.text } : {}),
      ...(data.pdf_base64 ? { pdfBase64: data.pdf_base64 } : {}),
      ...(data.filename ? { filename: data.filename } : {}),
    });

    const risk =
      Object.keys(extracted).length > 0 ? await assessRisk(extracted) : {};
    const updates = { ...extracted, ...risk };
    console.log(
      `[extractComplaint] ${Object.keys(updates).length} fields for ${data.complaint_id}:`,
      JSON.stringify(updates)
    );

    const record = await persist(data.complaint_id, updates, "ai");

    const changed = Object.keys(updates);
    const message =
      changed.length === 0
        ? "I couldn't find any complaint details in that source. Try pasting the customer email text or a clearer PDF."
        : `I extracted ${changed.length} field${changed.length === 1 ? "" : "s"}: ${changed
            .map((f) => `**${f.replace(/_/g, " ")}**`)
            .join(", ")}.` +
          (risk["severity_suggested"]
            ? ` Suggested severity is **${risk["severity_suggested"]}**. ${risk["initial_risk_assessment"] ?? ""}`
            : "") +
          ` The record is now **${record.status.replace(/_/g, " ")}**.`;

    return { record, updates, message };
  });

/** Applies a natural-language edit as a field diff, persists, and audits as 'user'. */
export const chatPatch = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => ChatPatchInput.parse(input))
  .handler(async ({ data }) => {
    const { chatDiff, persist } = await import("./complaint-ai.server");

    const updates = await chatDiff(data.current, data.message);
    const record = await persist(data.complaint_id, updates, "user");

    const changed = Object.keys(updates);
    const message =
      changed.length === 0
        ? "Nothing in the record needed changing based on that. Let me know which field to update."
        : `Updated ${changed
            .map((f) => `**${f.replace(/_/g, " ")}** → ${updates[f]}`)
            .join(", ")}. The record is now **${record.status.replace(/_/g, " ")}**.`;

    return { record, updates, message };
  });
