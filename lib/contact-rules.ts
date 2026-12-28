/**
 * The contact form's rules, one copy for both sides: the form checks them
 * first (a courtesy, with field-level messages), the route checks them again
 * (the real check: the route is reachable without the form).
 */

export const EMAIL_RE = /^[^\s@<>]+@[^\s@.<>]+(\.[^\s@.<>]+)+$/;

/** Characters per field. */
export const CONTACT_LIMITS = { name: 200, email: 320, message: 5000 } as const;

export type ContactField = keyof typeof CONTACT_LIMITS;

/**
 * A field people never see (kept off screen, out of the tab order): a bot
 * that fills every input fills it too, and the route then sends nothing.
 * Its name is a token no autofill profile maps ("website" was one, so a
 * visitor's password manager could fill it and lose their message).
 */
export const HONEYPOT_FIELD = "pe_contact_ref";

/** Line breaks and other control characters: never in a name or an address (the name is the subject line). */
const CONTROL = /[\u0000-\u001f\u007f]/;
const CONTROL_ALL = /[\u0000-\u001f\u007f]/g;

/**
 * What the form sends for a field: a name's pasted tabs and line breaks
 * become spaces (cleanContactField then collapses them), so a paste never
 * fails the route's check with no field marked. Other fields go as typed;
 * the route still refuses control characters in a name (defence in depth).
 */
export function normalizeContactInput(value: string, field: ContactField): string {
  return field === "name" ? value.replace(CONTROL_ALL, " ") : value;
}

/**
 * A field's value as it is sent, or null when it breaks a rule: a string,
 * trimmed, not empty, within its limit, a plausible address for `email`, and
 * for the name and the address no control characters. The name's inner
 * spaces collapse to one; the message keeps its line breaks.
 */
export function cleanContactField(value: unknown, field: ContactField): string | null {
  if (typeof value !== "string") return null;
  let v = value.trim();
  if (field !== "message" && CONTROL.test(v)) return null;
  if (field === "name") v = v.replace(/\s+/g, " ");
  if (!v || v.length > CONTACT_LIMITS[field]) return null;
  if (field === "email" && !EMAIL_RE.test(v)) return null;
  return v;
}
