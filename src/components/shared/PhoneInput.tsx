"use client";

import { cn } from "@/lib/utils";

/**
 * Phone input with automatic country-code handling.
 *
 * The hotel types just the national number — the country code is prepended
 * automatically (default India +91, switchable for NRI / international
 * guests). The emitted value is the full international form, e.g.
 * "+91 98765 43210", so WhatsApp sends, tel: links and guest lookups always
 * carry the dialling code without anyone typing it.
 *
 * Values WITHOUT a country code (legacy data) parse as national digits under
 * the selected country and gain the code as soon as the field is edited.
 */

const COUNTRIES: { code: string; label: string }[] = [
  { code: "91", label: "🇮🇳 India +91" },
  { code: "971", label: "🇦🇪 UAE +971" },
  { code: "966", label: "🇸🇦 Saudi +966" },
  { code: "977", label: "🇳🇵 Nepal +977" },
  { code: "1", label: "🇺🇸/🇨🇦 +1" },
  { code: "44", label: "🇬🇧 UK +44" },
  { code: "61", label: "🇦🇺 Australia +61" },
  { code: "65", label: "🇸🇬 Singapore +65" },
  { code: "60", label: "🇲🇾 Malaysia +60" },
];

const KNOWN_CODES = COUNTRIES.map((c) => c.code).sort((a, b) => b.length - a.length); // longest first

function digitsOf(v: string): string {
  return v.replace(/\D/g, "");
}

/** Split a stored phone into { countryCode, nationalDigits }. */
function splitPhone(value: string, defaultCode: string): { code: string; national: string } {
  let digits = digitsOf(value);
  while (digits.startsWith("0")) digits = digits.slice(1); // stray trunk zero
  for (const code of KNOWN_CODES) {
    if (digits.startsWith(code) && digits.length - code.length >= 6) {
      return { code, national: digits.slice(code.length) };
    }
  }
  return { code: defaultCode || "91", national: digits };
}

/** Indian-style spacing for the national part (5-5 for 10 digits). */
function formatNational(national: string): string {
  if (national.length === 10) return `${national.slice(0, 5)} ${national.slice(5)}`;
  if (national.length === 12 && national.startsWith("91")) {
    const n = national.slice(2);
    return `${n.slice(0, 5)} ${n.slice(5)}`;
  }
  return national;
}

interface PhoneInputProps {
  /** Stored value — accepts legacy formats; always emits "+{code} {national}". */
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  required?: boolean;
  id?: string;
  ariaLabel?: string;
  className?: string;
}

export function PhoneInput({ value, onChange, disabled, required, id, ariaLabel, className }: PhoneInputProps) {
  const detected = splitPhone(value, "91");
  const national = detected.national;
  const selectDisabled = disabled || national.length > 0;

  function emit(code: string, nat: string) {
    onChange(nat ? `+${code} ${formatNational(nat)}` : "");
  }

  return (
    <div className={cn("flex items-stretch", className)}>
      <select
        aria-label="Country code"
        className="field w-auto shrink-0 rounded-r-none pr-1 pl-2 text-[13px] cursor-pointer"
        value={detected.code}
        disabled={selectDisabled}
        onChange={(e) => emit(e.target.value, national)}
      >
        {COUNTRIES.map((c) => (
          <option key={c.code} value={c.code}>
            {c.label}
          </option>
        ))}
      </select>
      <input
        id={id}
        type="tel"
        inputMode="numeric"
        className="field flex-1 min-w-0 rounded-l-none border-l-0 font-mono text-[13.5px]"
        value={formatNational(national)}
        disabled={disabled}
        required={required}
        aria-label={ariaLabel}
        placeholder="98765 43210"
        onChange={(e) => {
          const digits = digitsOf(e.target.value).slice(0, 14);
          if (digits === national) return; // no change
          emit(detected.code, digits);
        }}
        onKeyDown={(e) => {
          if (e.key === " ") e.preventDefault(); // spaces come from formatting
        }}
      />
    </div>
  );
}
