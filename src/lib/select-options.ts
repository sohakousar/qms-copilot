export interface SelectOption {
  value: string;
  label: string;
}

export const SOURCE_OPTIONS: SelectOption[] = [
  { value: "pharmacy", label: "Pharmacy" },
  { value: "hospital", label: "Hospital" },
  { value: "patient", label: "Patient" },
  { value: "phone", label: "Phone" },
  { value: "email", label: "Email" },
  { value: "letter", label: "Letter" },
  { value: "portal", label: "Portal" },
  { value: "healthcare_professional", label: "Healthcare Professional" },
  { value: "sales_rep", label: "Sales Rep" },
  { value: "distributor", label: "Distributor" },
  { value: "regulatory", label: "Regulatory Authority" },
  { value: "internal", label: "Internal" },
  { value: "customer", label: "Customer" },
];

export const CATEGORY_OPTIONS: SelectOption[] = [
  { value: "packaging_defect", label: "Packaging Defect" },
  { value: "labeling_error", label: "Labeling Error" },
  { value: "product_quality", label: "Product Quality" },
  { value: "adulteration", label: "Adulteration / Contamination" },
  { value: "temperature_excursion", label: "Temperature Excursion" },
  { value: "missing_product", label: "Missing Product" },
  { value: "adverse_event", label: "Adverse Event" },
  { value: "other", label: "Other" },
];

export const SEVERITY_OPTIONS: SelectOption[] = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "critical", label: "Critical" },
];

/** Synonyms produced by the AI extraction that don't match option values verbatim. */
const SYNONYMS: Record<string, string> = {
  // severity (GxP wording -> UI scale)
  major: "high",
  moderate: "medium",
  minor: "low",
  serious: "high",
  // category
  packaging: "packaging_defect",
  "packaging defect": "packaging_defect",
  labeling: "labeling_error",
  labelling: "labeling_error",
  "label error": "labeling_error",
  discoloration: "product_quality",
  discolouration: "product_quality",
  appearance: "product_quality",
  efficacy: "product_quality",
  "product defect": "product_quality",
  quality: "product_quality",
  contamination: "adulteration",
  "foreign particulate": "adulteration",
  "foreign matter": "adulteration",
  particulate: "adulteration",
  "cold chain": "temperature_excursion",
  temperature: "temperature_excursion",
  "missing units": "missing_product",
  shortage: "missing_product",
  "adverse reaction": "adverse_event",
  "side effect": "adverse_event",
  // source
  chemist: "pharmacy",
  "retail pharmacy": "pharmacy",
  pharmacies: "pharmacy",
  consumer: "customer",
  "end user": "customer",
  "call": "phone",
  telephone: "phone",
  "phone call": "phone",
  "e-mail": "email",
  mail: "email",
  "web portal": "portal",
  website: "portal",
  clinic: "hospital",
  "medical centre": "hospital",
  "medical center": "hospital",
  doctor: "healthcare_professional",
  physician: "healthcare_professional",
  nurse: "healthcare_professional",
  pharmacist: "healthcare_professional",
  hcp: "healthcare_professional",
  "regulatory authority": "regulatory",
  agency: "regulatory",
  "sales rep": "sales_rep",
  "sales representative": "sales_rep",
  "field rep": "sales_rep",
  wholesaler: "distributor",
};

const canon = (v: string) => v.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");

/**
 * Maps a raw (possibly AI-generated) value onto one of the dropdown's option
 * values. Returns null when no confident match exists.
 */
export function normalizeOption(raw: string, options: SelectOption[]): string | null {
  const v = canon(raw);
  if (!v) return null;

  for (const o of options) {
    if (canon(o.value) === v || canon(o.label) === v) return o.value;
  }

  const mapped = SYNONYMS[v];
  if (mapped && options.some((o) => o.value === mapped)) return mapped;

  // partial containment as a last resort (e.g. "Packaging Defect - crushed carton")
  for (const o of options) {
    if (v.includes(canon(o.label)) || canon(o.label).includes(v)) return o.value;
  }
  for (const [syn, target] of Object.entries(SYNONYMS)) {
    if (v.includes(syn) && options.some((o) => o.value === target)) return target;
  }

  return null;
}
