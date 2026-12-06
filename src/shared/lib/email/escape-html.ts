// Used to interpolate user-supplied form values into email HTML templates
// without letting a stray `<` corrupt the markup or allowing HTML injection
// into the admin inbox. Deliberately conservative — also escapes quotes so
// values are safe inside HTML attributes.
export const escapeHtml = (value: unknown): string => {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
};
