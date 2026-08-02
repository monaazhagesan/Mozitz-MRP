export interface CountryOption {
  name: string;
  dial: string;
  iso: string;
}

// Top 20 most common vendor countries for this app's user base — shown by
// default in the country picker instead of a full 195-country list nobody
// needs to scroll through. "Other" (handled separately by the picker UI)
// covers anything not in this set.
export const TOP_COUNTRIES: CountryOption[] = [
  { name: "India", dial: "+91", iso: "IN" },
  { name: "United States", dial: "+1", iso: "US" },
  { name: "United Kingdom", dial: "+44", iso: "GB" },
  { name: "United Arab Emirates", dial: "+971", iso: "AE" },
  { name: "Singapore", dial: "+65", iso: "SG" },
  { name: "Australia", dial: "+61", iso: "AU" },
  { name: "Canada", dial: "+1", iso: "CA" },
  { name: "Germany", dial: "+49", iso: "DE" },
  { name: "France", dial: "+33", iso: "FR" },
  { name: "China", dial: "+86", iso: "CN" },
  { name: "Japan", dial: "+81", iso: "JP" },
  { name: "Saudi Arabia", dial: "+966", iso: "SA" },
  { name: "South Africa", dial: "+27", iso: "ZA" },
  { name: "Brazil", dial: "+55", iso: "BR" },
  { name: "Italy", dial: "+39", iso: "IT" },
  { name: "Spain", dial: "+34", iso: "ES" },
  { name: "Netherlands", dial: "+31", iso: "NL" },
  { name: "Switzerland", dial: "+41", iso: "CH" },
  { name: "Malaysia", dial: "+60", iso: "MY" },
  { name: "New Zealand", dial: "+64", iso: "NZ" },
];

// Dial codes for the phone Country Code dropdown — deduplicated (US/Canada
// both use +1), sorted numerically.
export const DIAL_CODES: string[] = Array.from(new Set(TOP_COUNTRIES.map(c => c.dial))).sort(
  (a, b) => parseInt(a.replace("+", ""), 10) - parseInt(b.replace("+", ""), 10)
);

export const findCountryByName = (name: string): CountryOption | undefined =>
  TOP_COUNTRIES.find(c => c.name.toLowerCase() === name.trim().toLowerCase());

/**
 * India requires exactly 10 digits; every other country just needs a
 * plausible minimum (6) since international mobile number lengths vary
 * widely (e.g. Germany can run to 11-12 digits, Singapore is 8).
 */
export const validatePhoneDigits = (country: string, digits: string): string | null => {
  if (!digits) return "Phone number is required";
  if (!/^\d+$/.test(digits)) return "Phone number must contain digits only";

  const isIndia = country.trim().toLowerCase() === "india";
  if (isIndia) {
    return digits.length === 10 ? null : "Indian phone numbers must be exactly 10 digits";
  }
  return digits.length >= 6 ? null : "Phone number must be at least 6 digits";
};
