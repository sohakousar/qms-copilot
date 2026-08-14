import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ComplaintFormState, ComplaintStatus } from "@/types/complaint";
import { REQUIRED_FOR_COMMIT } from "@/types/complaint";

import { cn } from "@/lib/utils";
import { NormalizedSelect } from "@/components/normalized-select";
import { NormalizedDate } from "@/components/normalized-date";
import {
  CATEGORY_OPTIONS,
  SEVERITY_OPTIONS,
  SOURCE_OPTIONS,
} from "@/lib/select-options";
import { Sparkles } from "lucide-react";



interface ComplaintFormProps {
  complaint: ComplaintFormState;
  onChange: (complaint: ComplaintFormState) => void;
  onSelectField?: (field: keyof ComplaintFormState) => void;
  onCommit: () => void | Promise<void>;
  committing?: boolean;
  recentlyUpdated?: Set<keyof ComplaintFormState>;
  className?: string;
}


const statusLabel: Record<ComplaintStatus, string> = {
  pending_triage: "Pending Triage",
  ready_to_commit: "Ready to Commit",
  committed: "Committed",
};

const statusVariant: Record<
  ComplaintStatus,
  "default" | "secondary" | "destructive" | "outline"
> = {
  pending_triage: "secondary",
  ready_to_commit: "outline",
  committed: "outline",
};

const aiHighlightClass =
  "border-green-300/60 bg-green-50/50 dark:border-green-700/60 dark:bg-green-950/30";

const readyToCommitBadgeClass =
  "bg-green-100 text-green-700 border-green-200 hover:bg-green-100 dark:bg-green-900/30 dark:text-green-300 dark:border-green-700";


export function ComplaintForm({
  complaint,
  onChange,
  onSelectField,
  onCommit,
  committing = false,
  recentlyUpdated,
  className,
}: ComplaintFormProps) {
  const isHighlighted = (field: keyof ComplaintFormState) =>
    recentlyUpdated?.has(field) ?? false;

  const updateField = <K extends keyof ComplaintFormState>(
    field: K,
    value: ComplaintFormState[K]
  ) => {
    onChange({ ...complaint, [field]: value });
  };

  const handleSelect = (field: keyof ComplaintFormState, value: string) => {
    onSelectField?.(field);
    updateField(field, value);
  };

  // Silent normalization of AI values must NOT count as a user selection.
  const handleNormalize = (field: keyof ComplaintFormState, value: string) => {
    updateField(field, value);
  };



  const allRequiredFilled = REQUIRED_FOR_COMMIT.every(
    (field) => complaint[field].trim().length > 0
  );

  const isCommitted = complaint.status === "committed";
  const canCommit = allRequiredFilled && !committing && !isCommitted;

  const handleCommit = () => {
    if (!canCommit) return;
    void onCommit();
  };


  return (
    <Card className={cn("flex h-full flex-col overflow-hidden", className)}>
      <CardHeader className="shrink-0">
        <div className="flex items-center justify-between gap-4">
          <CardTitle className="text-lg">Log Customer Complaint</CardTitle>
          <Badge
            variant={statusVariant[complaint.status]}
            className={cn(
              complaint.status === "ready_to_commit" && readyToCommitBadgeClass
            )}
          >
            {statusLabel[complaint.status]}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="flex-1 space-y-6 overflow-y-auto pr-2">
        {/* Section 1: Origin & Customer Details */}
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-muted-foreground">1. Origin & Customer Details</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="complaint_source">Complaint Source</Label>
              <NormalizedSelect
                id="complaint_source"
                value={complaint.complaint_source}
                options={SOURCE_OPTIONS}
                placeholder="Select source"
                onValueChange={(value) => handleSelect("complaint_source", value)}
                onNormalize={(value) => handleNormalize("complaint_source", value)}
                className={cn(isHighlighted("complaint_source") && aiHighlightClass)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="customer_name">Customer / Reporter Name</Label>
              <Input
                id="customer_name"
                value={complaint.customer_name}
                onChange={(e) => updateField("customer_name", e.target.value)}
                placeholder="e.g. Acme Pharmacy"
                className={cn(isHighlighted("customer_name") && aiHighlightClass)}
              />
            </div>
          </div>
        </section>

        {/* Section 2: Product & Batch Identification */}
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-muted-foreground">2. Product & Batch Identification</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="product_name">Product Name</Label>
              <Input
                id="product_name"
                value={complaint.product_name}
                onChange={(e) => updateField("product_name", e.target.value)}
                placeholder="e.g. Ibuprofen Tablets"
                className={cn(isHighlighted("product_name") && aiHighlightClass)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="product_strength">Strength / Dosage</Label>
              <Input
                id="product_strength"
                value={complaint.product_strength}
                onChange={(e) => updateField("product_strength", e.target.value)}
                placeholder="e.g. 200 mg"
                className={cn(isHighlighted("product_strength") && aiHighlightClass)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="batch_lot_number">Batch / Lot Number</Label>
              <Input
                id="batch_lot_number"
                value={complaint.batch_lot_number}
                onChange={(e) => updateField("batch_lot_number", e.target.value)}
                placeholder="e.g. LOT-2025-001"
                className={cn(isHighlighted("batch_lot_number") && aiHighlightClass)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="affected_quantity">Affected Quantity</Label>
              <Input
                id="affected_quantity"
                value={complaint.affected_quantity}
                onChange={(e) => updateField("affected_quantity", e.target.value)}
                placeholder="e.g. 12 units"
                className={cn(isHighlighted("affected_quantity") && aiHighlightClass)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="manufacturing_date">Manufacturing Date</Label>
              <NormalizedDate
                id="manufacturing_date"
                value={complaint.manufacturing_date}
                onValueChange={(value) => updateField("manufacturing_date", value)}
                className={cn(isHighlighted("manufacturing_date") && aiHighlightClass)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="expiry_date">Expiry Date</Label>
              <NormalizedDate
                id="expiry_date"
                value={complaint.expiry_date}
                onValueChange={(value) => updateField("expiry_date", value)}
                className={cn(isHighlighted("expiry_date") && aiHighlightClass)}
              />
            </div>
          </div>
        </section>

        {/* Section 3: Facility & Material Impact */}
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-muted-foreground">3. Facility & Material Impact</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="originating_site">Originating Site</Label>
              <Input
                id="originating_site"
                value={complaint.originating_site}
                onChange={(e) => updateField("originating_site", e.target.value)}
                placeholder="e.g. Plant 4, Line B"
                className={cn(isHighlighted("originating_site") && aiHighlightClass)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="impacted_materials">Impacted Materials</Label>
              <Input
                id="impacted_materials"
                value={complaint.impacted_materials}
                onChange={(e) => updateField("impacted_materials", e.target.value)}
                placeholder="e.g. API lot XYZ, foil laminate"
                className={cn(isHighlighted("impacted_materials") && aiHighlightClass)}
              />
            </div>
          </div>
        </section>

        {/* Section 4: Defect Analysis */}
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-muted-foreground">4. Defect Analysis</h3>
          <div className="grid grid-cols-1 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="complaint_category">Complaint Category</Label>
              <NormalizedSelect
                id="complaint_category"
                value={complaint.complaint_category}
                options={CATEGORY_OPTIONS}
                placeholder="Select category"
                onValueChange={(value) => handleSelect("complaint_category", value)}
                onNormalize={(value) => handleNormalize("complaint_category", value)}
                className={cn(isHighlighted("complaint_category") && aiHighlightClass)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="complaint_description">Complaint Description</Label>
              <Textarea
                id="complaint_description"
                value={complaint.complaint_description}
                onChange={(e) => updateField("complaint_description", e.target.value)}
                placeholder="Describe the defect, observation, or event in detail..."
                rows={4}
                className={cn(isHighlighted("complaint_description") && aiHighlightClass)}
              />
            </div>

            {/* AI Copilot Risk Assessment — visually distinct from manual fields */}
            <div className="rounded-lg border border-purple-100 bg-purple-50/50 p-4 dark:border-purple-900 dark:bg-purple-950/20">
              <div className="mb-3 flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-purple-600 dark:text-purple-400" />
                <h4 className="text-sm font-semibold text-purple-900 dark:text-purple-100">
                  AI Copilot Risk Assessment
                </h4>
                <Badge variant="outline" className="ml-auto text-xs border-purple-200 bg-white/70 text-purple-700 dark:border-purple-800 dark:bg-purple-950/40 dark:text-purple-300">
                  AI-generated
                </Badge>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="severity_suggested">Severity (Suggested)</Label>
                  <NormalizedSelect
                    id="severity_suggested"
                    value={complaint.severity_suggested}
                    options={SEVERITY_OPTIONS}
                    placeholder="Select severity"
                    onValueChange={(value) => handleSelect("severity_suggested", value)}
                onNormalize={(value) => handleNormalize("severity_suggested", value)}
                className={cn(isHighlighted("severity_suggested") && aiHighlightClass)}
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="suggested_next_action">Suggested Next Action</Label>
                  <Input
                    id="suggested_next_action"
                    value={complaint.suggested_next_action}
                    onChange={(e) => updateField("suggested_next_action", e.target.value)}
                    placeholder="e.g. Initiate investigation, retain batch"
                    className={cn(isHighlighted("suggested_next_action") && aiHighlightClass)}
                  />
                </div>
              </div>

              <div className="mt-3 space-y-1.5">
                <Label htmlFor="initial_risk_assessment">Initial Risk Assessment</Label>
                <Textarea
                  id="initial_risk_assessment"
                  value={complaint.initial_risk_assessment}
                  onChange={(e) => updateField("initial_risk_assessment", e.target.value)}
                  placeholder="Summarize initial risk and potential impact..."
                  rows={3}
                  className={cn(isHighlighted("initial_risk_assessment") && aiHighlightClass)}
                />
              </div>
            </div>

          </div>
        </section>

      </CardContent>


      <CardFooter className="shrink-0 flex-col items-stretch gap-2 border-t bg-muted/30 px-6 py-4 sm:flex-row sm:justify-end">
        <Button
          onClick={handleCommit}
          disabled={!canCommit}
          className={cn(
            canCommit
              ? "bg-purple-600 text-white hover:bg-purple-700 dark:bg-purple-600 dark:text-white dark:hover:bg-purple-700"
              : "bg-primary text-primary-foreground"
          )}
        >
          {committing ? "Committing..." : "Commit to QMS Ledger"}
        </Button>
      </CardFooter>

    </Card>
  );
}
