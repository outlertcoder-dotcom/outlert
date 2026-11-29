"use client";

import { useMemo, type Ref } from "react";
import { Combobox } from "@/components/ui/combobox";
import { countryOptions } from "@/config/countries";

/** Searchable country picker (all ISO countries; "UAE", "UK", "KSA" also match). */
export function CountryCombobox({
  id,
  value,
  onChange,
  onBlur,
  label = "Country",
  disabled,
  invalid,
  describedBy,
  ref,
}: {
  id?: string;
  value: string | null | undefined;
  onChange: (countryCode: string) => void;
  onBlur?: () => void;
  label?: string;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  ref?: Ref<HTMLButtonElement>;
}) {
  const options = useMemo(() => countryOptions(), []);
  return (
    <Combobox
      id={id}
      ref={ref}
      label={label}
      options={options}
      value={value}
      onChange={(v) => v && onChange(v)}
      onBlur={onBlur}
      placeholder="Choose a country"
      searchPlaceholder="Type a country"
      emptyMessage={(q) => `No countries match “${q}”.`}
      disabled={disabled}
      invalid={invalid}
      describedBy={describedBy}
    />
  );
}
