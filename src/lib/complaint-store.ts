import { supabase } from "@/integrations/supabase/client";
import { INITIAL_COMPLAINT, type ComplaintFormState } from "@/types/complaint";

export type FieldSource = "ai" | "user";
export type Provenance = Partial<Record<keyof ComplaintFormState, FieldSource>>;

/** Private bucket holding regulated complaint source documents. */
export const COMPLAINT_BUCKET = "complaint-documents";

/**
 * Uploads a complaint source document to private storage and records its
 * object path on the complaint row. Returns the stored path.
 */
export async function uploadSourceFile(
  complaintId: string,
  file: Blob,
  filename: string
): Promise<string> {
  const safeName = filename.replace(/[^\w.\-]+/g, "_") || "document.pdf";
  const path = `${complaintId}/${Date.now()}-${safeName}`;

  const { error: uploadError } = await supabase.storage
    .from(COMPLAINT_BUCKET)
    .upload(path, file, {
      contentType: file.type || "application/pdf",
      upsert: false,
    });
  if (uploadError) throw uploadError;

  const { error: updateError } = await supabase
    .from("complaints")
    .update({ source_file_url: path })
    .eq("id", complaintId);
  if (updateError) throw updateError;

  await supabase.from("audit_log").insert({
    complaint_id: complaintId,
    field_name: "source_file_url",
    old_value: null,
    new_value: path,
    changed_by: "user",
  });

  return path;
}

/** Creates a short-lived signed URL for a stored complaint document. */
export async function getSourceFileUrl(path: string, expiresInSeconds = 300) {
  const { data, error } = await supabase.storage
    .from(COMPLAINT_BUCKET)
    .createSignedUrl(path, expiresInSeconds);
  if (error) throw error;
  return data.signedUrl;
}

export const COMPLAINT_FIELDS = [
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
  "severity_suggested",
  "suggested_next_action",
  "initial_risk_assessment",
] as const satisfies readonly (keyof ComplaintFormState)[];

function toRow(complaint: ComplaintFormState) {
  const row: Record<string, string | null> = {};
  for (const field of COMPLAINT_FIELDS) {
    const value = complaint[field]?.trim() ?? "";
    row[field] = value.length > 0 ? value : null;
  }
  return row;
}

/**
 * Creates an empty draft complaint row if one doesn't exist yet, returning its
 * id. Field values are written at commit time so the audit log captures them.
 */
export async function ensureComplaint(complaint: ComplaintFormState): Promise<string> {
  if (complaint.id) return complaint.id;

  const { data, error } = await supabase
    .from("complaints")
    .insert({ status: complaint.status })
    .select("id")
    .single();

  if (error) throw error;
  return data.id;
}

export async function saveChatMessage(
  complaintId: string,
  role: "user" | "assistant",
  content: string
) {
  const { error } = await supabase
    .from("chat_messages")
    .insert({ complaint_id: complaintId, role, content });
  if (error) throw error;
}

/** Maps a complaints table row into the form state shape. */
export function rowToState(row: Record<string, unknown>): ComplaintFormState {
  const state = { ...INITIAL_COMPLAINT, id: String(row["id"] ?? "") } as ComplaintFormState;
  state.status = (row["status"] as ComplaintFormState["status"]) ?? "pending_triage";
  for (const field of COMPLAINT_FIELDS) {
    state[field] = (row[field] as string | null) ?? "";
  }
  return state;
}


/**
 * Persists the complaint, marks it committed, and writes one audit_log row per
 * field that holds a value, attributing it to the AI extraction or the user.
 */
export async function commitComplaint(
  complaint: ComplaintFormState,
  provenance: Provenance
): Promise<string> {
  const id = await ensureComplaint(complaint);

  const { data: existing } = await supabase
    .from("complaints")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  const row = toRow(complaint);

  const { error: updateError } = await supabase
    .from("complaints")
    .update({ ...row, status: "committed" })
    .eq("id", id);
  if (updateError) throw updateError;

  const auditRows: {
    complaint_id: string;
    field_name: string;
    old_value: string | null;
    new_value: string | null;
    changed_by: string;
  }[] = COMPLAINT_FIELDS.filter((field) => {
    const newValue = row[field];
    const oldValue = (existing?.[field] as string | null | undefined) ?? null;
    return newValue !== null && newValue !== oldValue;
  }).map((field) => ({
    complaint_id: id,
    field_name: field as string,
    old_value: (existing?.[field] as string | null | undefined) ?? null,
    new_value: row[field] ?? null,
    changed_by: (provenance[field] ?? "user") as string,
  }));

  auditRows.push({
    complaint_id: id,
    field_name: "status",
    old_value: (existing?.status as string | undefined) ?? null,
    new_value: "committed",
    changed_by: "user",
  });

  const { error: auditError } = await supabase.from("audit_log").insert(auditRows);
  if (auditError) throw auditError;

  return id;
}

export interface AuditHistoryRow {
  id: string;
  complaint_id: string;
  field_name: string | null;
  old_value: string | null;
  new_value: string | null;
  changed_by: string | null;
  created_at: string;
}

/** Fetches audit_log rows for a complaint in chronological order. */
export async function fetchAuditHistory(complaintId: string): Promise<AuditHistoryRow[]> {
  const { data, error } = await supabase
    .from("audit_log")
    .select("id, complaint_id, field_name, old_value, new_value, changed_by, created_at")
    .eq("complaint_id", complaintId)
    .order("created_at", { ascending: true });

  if (error) throw error;
  return (data ?? []) as AuditHistoryRow[];
}

