export interface CountryCodeOption {
  code: string;
  iso: string;
  label: string;
}

export const COUNTRY_CODES: CountryCodeOption[] = [
  { code: "+91", iso: "IN", label: "India (+91)" },
  { code: "+1", iso: "US", label: "United States / Canada (+1)" },
  { code: "+44", iso: "GB", label: "United Kingdom (+44)" },
  { code: "+61", iso: "AU", label: "Australia (+61)" },
  { code: "+65", iso: "SG", label: "Singapore (+65)" },
  { code: "+971", iso: "AE", label: "UAE (+971)" },
  { code: "+49", iso: "DE", label: "Germany (+49)" },
  { code: "+33", iso: "FR", label: "France (+33)" },
  { code: "+81", iso: "JP", label: "Japan (+81)" },
  { code: "+82", iso: "KR", label: "South Korea (+82)" },
  { code: "+55", iso: "BR", label: "Brazil (+55)" },
  { code: "+27", iso: "ZA", label: "South Africa (+27)" },
  { code: "+92", iso: "PK", label: "Pakistan (+92)" },
  { code: "+880", iso: "BD", label: "Bangladesh (+880)" },
  { code: "+94", iso: "LK", label: "Sri Lanka (+94)" },
  { code: "+977", iso: "NP", label: "Nepal (+977)" },
];
