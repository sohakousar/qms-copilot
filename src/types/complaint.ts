export type ComplaintStatus = "pending_triage" | "ready_to_commit" | "committed";

export interface ComplaintFormState {
  id: string;
  status: ComplaintStatus;
  complaint_source: string;
  customer_name: string;
  product_name: string;
  product_strength: string;
  batch_lot_number: string;
  affected_quantity: string;
  manufacturing_date: string;
  expiry_date: string;
  originating_site: string;
  impacted_materials: string;
  complaint_category: string;
  complaint_description: string;
  severity_suggested: string;
  suggested_next_action: string;
  initial_risk_assessment: string;
}

export const REQUIRED_FOR_COMMIT: (keyof ComplaintFormState)[] = [
  "customer_name",
  "product_name",
  "batch_lot_number",
  "complaint_description",
];

export const INITIAL_COMPLAINT: ComplaintFormState = {
  id: "",
  status: "pending_triage",
  complaint_source: "",
  customer_name: "",
  product_name: "",
  product_strength: "",
  batch_lot_number: "",
  affected_quantity: "",
  manufacturing_date: "",
  expiry_date: "",
  originating_site: "",
  impacted_materials: "",
  complaint_category: "",
  complaint_description: "",
  severity_suggested: "",
  suggested_next_action: "",
  initial_risk_assessment: "",
};
