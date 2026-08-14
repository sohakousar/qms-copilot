import { useEffect } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { normalizeOption, type SelectOption } from "@/lib/select-options";

interface NormalizedSelectProps {
  id: string;
  value: string;
  options: SelectOption[];
  placeholder: string;
  onValueChange: (value: string) => void;
  /** Called when an AI/extracted value is silently normalized — not a user selection. */
  onNormalize?: (value: string) => void;
  className?: string;
}

/**
 * A Select that tolerates AI-extracted values which don't exactly match an
 * option: it normalizes them onto a known option, or keeps the raw value
 * visible as an extra option so nothing renders blank.
 */
export function NormalizedSelect({
  id,
  value,
  options,
  placeholder,
  onValueChange,
  onNormalize,
  className,
}: NormalizedSelectProps) {

  const raw = value?.trim() ?? "";
  const matched = raw ? normalizeOption(raw, options) : null;

  useEffect(() => {
    if (raw && matched && matched !== raw) {
      console.debug(`[${id}] normalized AI value "${raw}" -> "${matched}"`);
      (onNormalize ?? onValueChange)(matched);
    } else if (raw && !matched) {
      console.warn(`[${id}] AI value "${raw}" matched no dropdown option; showing raw value`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raw, matched]);

  const effective = matched ?? raw;

  return (
    <Select value={effective} onValueChange={onValueChange}>
      <SelectTrigger id={id} className={className}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>

      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
        {raw && !matched ? <SelectItem value={raw}>{raw} (as extracted)</SelectItem> : null}
      </SelectContent>
    </Select>
  );
}
