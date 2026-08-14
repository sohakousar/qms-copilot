import { useEffect } from "react";
import { Input } from "@/components/ui/input";
import { toISODate } from "@/lib/date-normalize";

interface NormalizedDateProps {
  id: string;
  value: string;
  onValueChange: (value: string) => void;
  className?: string;
}

/**
 * A date field that tolerates AI-extracted wording: it normalizes recognizable
 * dates to ISO so the native date picker binds, and otherwise keeps the raw
 * value visible as text instead of rendering blank.
 */
export function NormalizedDate({ id, value, onValueChange, className }: NormalizedDateProps) {

  const raw = value?.trim() ?? "";
  const normalized = raw ? toISODate(raw) : null;

  useEffect(() => {
    if (raw && normalized && normalized !== raw) {
      console.debug(`[${id}] normalized AI date "${raw}" -> "${normalized}"`);
      onValueChange(normalized);
    } else if (raw && !normalized) {
      console.warn(`[${id}] AI date "${raw}" is not a recognizable date; showing raw value`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raw, normalized]);

  const isIso = !raw || /^\d{4}-\d{2}-\d{2}$/.test(normalized ?? raw);

  return (
    <Input
      id={id}
      type={isIso ? "date" : "text"}
      value={normalized ?? raw}
      onChange={(e) => onValueChange(e.target.value)}
      className={className}
      {...(isIso ? {} : { title: `As extracted: ${raw}` })}
    />

  );
}
