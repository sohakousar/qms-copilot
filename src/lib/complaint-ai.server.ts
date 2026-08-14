import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { PDFParse } from "pdf-parse";
import {
  CATEGORY_OPTIONS,
  SEVERITY_OPTIONS,
  SOURCE_OPTIONS,
  normalizeOption,
  type SelectOption,
} from "@/lib/select-options";
import { DATE_FIELDS, toISODate } from "@/lib/date-normalize";
import { REQUIRED_FOR_COMMIT } from "@/types/complaint";


const GATEWAY = "https://api.groq.com/openai/v1/chat/completions";
const MODEL = "llama-3.3-70b-versatile";

export const EXTRACT_FIELDS = [
  "complaint_source",
  "customer_name",
  "product_name",
  "product_strength",
  "batch_lot_number",
  "affected_quantity",
  "manufacturing_date",
  "expiry_date",
  "originating_site",
  "impacted_materials",
  "complaint_category",
  "complaint_description",
] as const;

export const RISK_FIELDS = [
  "severity_suggested",
  "suggested_next_action",
  "initial_risk_assessment",
] as const;

export const ALL_FIELDS = [...EXTRACT_FIELDS, ...RISK_FIELDS] as const;

export type FieldName = (typeof ALL_FIELDS)[number];


function objectSchema(
  fields: readonly string[],
  descriptions: Record<string, string> = {},
  requiredList?: readonly string[]
) {
  return {
    type: "object",
    properties: Object.fromEntries(
      fields.map((f) => [
        f,
        { type: ["string", "null"], description: descriptions[f] ?? `Value for ${f}, or null if not stated.` },
      ])
    ),
    required: requiredList ? [...requiredList] : [...fields],
    additionalProperties: false,
  };
}

async function callTool(
  apiKey: string,
  system: string,
  content: string,
  toolName: string,
  schema: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const res = await fetch(GATEWAY, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: MODEL,
      messages: [
        { role: "system", content: system },
        { role: "user", content },
      ],
      tools: [{ type: "function", function: { name: toolName, parameters: schema } }],
      tool_choice: { type: "function", function: { name: toolName } },
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    if (res.status === 429) throw new Error("AI rate limit reached. Please retry in a moment.");
    if (res.status === 402) throw new Error("AI credits exhausted. Add credits in Settings → Plans & credits.");
    throw new Error(`AI request failed (${res.status}): ${body.slice(0, 400)}`);
  }

  const json = (await res.json()) as {
    choices?: { message?: { tool_calls?: { function?: { arguments?: string } }[] } }[];
  };
  const args = json.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments;
  if (!args) throw new Error("AI returned no structured output.");
  return JSON.parse(args) as Record<string, unknown>;
}

function clean(raw: Record<string, unknown>, fields: readonly string[]) {
  const out: Record<string, string> = {};
  for (const f of fields) {
    const v = raw[f];
    if (typeof v === "string" && v.trim().length > 0 && v.trim().toLowerCase() !== "null") {
      out[f] = v.trim();
    }
  }
  // Normalization is cosmetic: it must never be able to fail the whole extraction.
  try {
    return normalizeDateFields(normalizeChoiceFields(out));
  } catch (error) {
    console.error("[extract] normalization failed, returning raw values", error);
    return out;
  }
}

/** Coerces AI date wording into the ISO value the date inputs bind to. */
function normalizeDateFields(values: Record<string, string>) {
  for (const field of DATE_FIELDS) {
    const raw = values[field];
    if (!raw) continue;
    const isoValue = toISODate(raw);
    if (isoValue) values[field] = isoValue;
  }
  return values;
}

const SOURCE_INSTRUCTION =
  "Classification of HOW/FROM WHOM the complaint arrived. Return ONE short label only, chosen from: " +
  "Pharmacy, Customer, Patient, Hospital, Distributor, Healthcare Professional, Phone, Email, Letter, " +
  "Portal, Sales Rep, Regulatory Authority. Infer it from context in BOTH PDFs and plain pasted text or " +
  "chat messages. Examples: 'Apollo Pharmacy reported...' -> Pharmacy; 'a customer called to report...' -> " +
  "Phone; 'we received an email from a patient' -> Email; 'Dr. Rao at City Hospital flagged...' -> Hospital; " +
  "'our wholesaler returned units' -> Distributor; 'forwarded by the sales rep' -> Sales Rep; 'the health " +
  "authority sent a query' -> Regulatory Authority. NEVER copy a document title, heading, form name, or " +
  "subject line (e.g. 'Customer Complaint Report' is NOT valid). If the channel is unclear but the reporter " +
  "type is known, use the reporter type; if the reporter is unclear but the channel is known, use the " +
  "channel. Leave empty only when nothing at all indicates a source.";

const MFG_INSTRUCTION =
  "Manufacturing / production date. ALWAYS return strict ISO format YYYY-MM-DD, converting any wording " +
  "such as '15 Jan 2025', 'Jan 15, 2025', '15/01/2025' or 'MFG 01-2025'. If only month and year are given, " +
  "use the first day of that month.";

const EXP_INSTRUCTION =
  "Expiry / use-before date. ALWAYS return strict ISO format YYYY-MM-DD, converting any wording such as " +
  "'EXP 06/2027', 'June 2027' or '30-JUN-2027'. If only month and year are given, use the first day of " +
  "that month.";

const CHOICE_FIELDS: Record<string, SelectOption[]> = {
  complaint_source: SOURCE_OPTIONS,
  complaint_category: CATEGORY_OPTIONS,
  severity_suggested: SEVERITY_OPTIONS,
};

/** Maps AI wording onto the same option values the form dropdowns use. */
function normalizeChoiceFields(values: Record<string, string>) {
  for (const [field, options] of Object.entries(CHOICE_FIELDS)) {
    const raw = values[field];
    if (!raw) continue;
    const matched = normalizeOption(raw, options);
    if (matched) values[field] = matched;
  }
  return values;
}

export function serverSupabase() {
  return createClient<Database>(
    process.env["SUPABASE_URL"]!,
    process.env["SUPABASE_SERVICE_ROLE_KEY"]!,
    { auth: { persistSession: false } }
  );
}

function apiKey() {
  const key = process.env["GROQ_API_KEY"];
  if (!key) throw new Error("Missing GROQ_API_KEY");
  return key;
}

export async function extractFields(input: { text?: string; pdfBase64?: string; filename?: string }) {
  let extractedPdfText = "";
  if (input.pdfBase64) {
    try {
      let base64Data = input.pdfBase64;
      if (base64Data.startsWith("data:")) {
        const commaIndex = base64Data.indexOf(",");
        if (commaIndex !== -1) {
          base64Data = base64Data.substring(commaIndex + 1);
        }
      }
      const buffer = Buffer.from(base64Data, "base64");
      const pdfResult = await new PDFParse({ data: buffer }).getText();
      extractedPdfText = pdfResult.text || "";
      console.log(`[extract] Successfully parsed PDF, extracted ${extractedPdfText.length} characters.`);
    } catch (err) {
      console.error("[extract] Failed to parse PDF:", err);
      throw new Error(`Failed to parse the PDF document: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  let sourceText = "";
  if (input.text) {
    sourceText += `PASTED TEXT / USER MESSAGE:\n${input.text}\n\n`;
  }
  if (extractedPdfText) {
    sourceText += `EXTRACTED PDF TEXT:\n${extractedPdfText}\n\n`;
  }

  const promptContent =
    "Extract pharmaceutical product complaint intake fields from the following source. " +
    "Use null for anything not explicitly stated. Do not invent values.\n\n" +
    "Work through the document systematically and consider EVERY field below before answering. " +
    "Values are often in tables, headers, labels or free text (e.g. 'Batch No.', 'B/N', 'Lot', " +
    "'Strength', 'Grade', 'Qty affected', 'Units affected', 'Site', 'Plant', 'Manufactured at', " +
    "'Components', 'Materials involved'). Read labels flexibly and map synonyms onto the correct " +
    "field. Fields to fill: " + EXTRACT_FIELDS.join(", ") + ". " +
    "Only return null for a field when the document truly says nothing about it — never skip a " +
    "field that is present in the source.\n\n" +
    "complaint_source is the ONE exception: always infer it from context (who reported it and by " +
    "what channel), whether the source is a PDF or plain pasted text. Only leave it null if the " +
    "text gives no hint at all about who reported the issue or how.\n\n" +
    "SOURCE TEXT:\n" + sourceText;

  const raw = await callTool(
    apiKey(),
    "You are a GxP pharmaceutical quality analyst extracting complaint intake data. Be literal and conservative, except for complaint_source which must be a classification, never copied text.",
    promptContent,
    "record_complaint_fields",
    objectSchema(EXTRACT_FIELDS, {
      complaint_source: SOURCE_INSTRUCTION,
      manufacturing_date: MFG_INSTRUCTION,
      expiry_date: EXP_INSTRUCTION,
      complaint_category: "e.g. Packaging Defect, Foreign Particulate, Efficacy, Labeling, Contamination.",
    })
  );
  console.log("[extract] raw model output:", JSON.stringify(raw));
  const cleaned = clean(raw, EXTRACT_FIELDS);
  console.log("[extract] normalized fields:", JSON.stringify(cleaned));
  return cleaned;
}

export async function assessRisk(fields: Record<string, string>) {
  const raw = await callTool(
    apiKey(),
    "You are a pharmaceutical quality risk assessor. Follow GxP conventions. Reason explicitly " +
      "before concluding: never state a severity as a bare verdict.",
    "Given these extracted complaint fields, assess the risk.\n\n" +
      JSON.stringify(fields, null, 2) +
      "\n\nProduce the fields in this order and reason FIRST:\n\n" +
      "1) initial_risk_assessment — 2-4 sentences of explicit reasoning that address, in order:\n" +
      "   a. Patient safety impact: could this harm someone if used as-is?\n" +
      "   b. Product quality/efficacy impact: does the defect affect potency, sterility, dosing accuracy or stability?\n" +
      "   c. Scope: isolated units versus a potentially systemic batch or process issue.\n" +
      "   d. Regulatory implication: does this rise to a reportable event (e.g. field alert, recall, adverse event report)?\n" +
      "   The final sentence must justify the severity in the form: '<Severity> severity is assigned because " +
      "<specific driving factor>, despite <mitigating factor>.' Never write a bare conclusion like 'Major.'\n" +
      "   Where the record is silent, say what is unknown rather than inventing facts.\n\n" +
      "2) severity_suggested — exactly one of: Critical, Major, Minor. It must match the severity named in the " +
      "justification sentence above.\n\n" +
      "3) suggested_next_action — one short imperative sentence that resolves the single biggest open question the " +
      "reasoning surfaced (e.g. if scope is uncertain, direct the action at determining batch scope; if reportability " +
      "is uncertain, direct it at the regulatory assessment). Do not give a generic 'refer to QA' instruction.",
    "record_risk_assessment",
    {
      type: "object",
      properties: {
        initial_risk_assessment: {
          type: "string",
          description:
            "2-4 sentences of explicit reasoning covering patient safety, product quality/efficacy, scope " +
            "(isolated vs systemic), and regulatory reportability, ending with '<Severity> severity is assigned " +
            "because <factor>, despite <mitigating factor>.'",
        },
        severity_suggested: {
          type: "string",
          enum: ["Critical", "Major", "Minor"],
          description: "Must match the severity justified in initial_risk_assessment.",
        },
        suggested_next_action: {
          type: "string",
          description:
            "One imperative sentence targeting the specific open question identified in the reasoning; never a generic QA referral.",
        },
      },
      required: ["initial_risk_assessment", "severity_suggested", "suggested_next_action"],
      additionalProperties: false,
    }
  );
  return clean(raw, RISK_FIELDS);
}

export async function chatDiff(current: Record<string, string>, message: string) {
  const raw = await callTool(
    apiKey(),
    "You maintain a pharmaceutical complaint record. Return ONLY fields the user's message changes or adds; " +
      "return null for every field that should stay as-is. Never restate unchanged values.",
    "CURRENT RECORD:\n" +
      JSON.stringify(current, null, 2) +
      `\n\nUSER MESSAGE:\n${message}\n\nReturn the diff only.`,
    "patch_complaint_fields",
    objectSchema(ALL_FIELDS, {
      complaint_source: SOURCE_INSTRUCTION,
      manufacturing_date: MFG_INSTRUCTION,
      expiry_date: EXP_INSTRUCTION,
      severity_suggested: "One of Critical, Major, Minor — only if the user changes it.",
    }, [])
  );
  return clean(raw, ALL_FIELDS);
}

export function nextStatus(merged: Record<string, string | null | undefined>) {
  return REQUIRED_FOR_COMMIT.every((f) => (merged[f] ?? "").toString().trim().length > 0)
    ? "ready_to_commit"
    : "pending_triage";
}

export async function persist(
  complaintId: string,
  updates: Record<string, string>,
  changedBy: "ai" | "user"
) {
  const supabase = serverSupabase();
  const { data: existing, error: readError } = await supabase
    .from("complaints")
    .select("*")
    .eq("id", complaintId)
    .maybeSingle();
  if (readError) throw readError;
  if (!existing) throw new Error("Complaint not found");

  const merged = { ...existing, ...updates } as Record<string, string | null>;
  const status = existing.status === "committed" ? "committed" : nextStatus(merged);

  const { data: updated, error: updateError } = await supabase
    .from("complaints")
    .update({ ...updates, status })
    .eq("id", complaintId)
    .select("*")
    .single();
  if (updateError) throw updateError;

  const auditRows = Object.entries(updates)
    .filter(([field, value]) => (existing as Record<string, unknown>)[field] !== value)
    .map(([field, value]) => ({
      complaint_id: complaintId,
      field_name: field,
      old_value: ((existing as Record<string, unknown>)[field] as string | null) ?? null,
      new_value: value,
      changed_by: changedBy,
    }));

  if (existing.status !== status) {
    auditRows.push({
      complaint_id: complaintId,
      field_name: "status",
      old_value: existing.status,
      new_value: status,
      changed_by: changedBy,
    });
  }

  if (auditRows.length > 0) {
    const { error: auditError } = await supabase.from("audit_log").insert(auditRows);
    if (auditError) throw auditError;
  }

  return updated;
}
