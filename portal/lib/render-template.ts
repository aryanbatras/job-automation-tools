/**
 * Fill template variables. Kept in its own module with no server imports, so
 * the template editor can show a live preview in the browser.
 *
 * A variable can carry a default in quotes, as in `{{greeting:"there"}}`. The
 * default is used when the value is empty, so a draft never shows a raw
 * placeholder such as `Hi {{greeting}},`.
 */
export function renderTemplate(template: string, variables: Record<string, string>): string {
  return template.replace(
    /\{\{\s*([a-z][a-z0-9]*)\s*(?::\s*"([^"]*)")?\s*\}\}/gi,
    (match, key: string, fallback: string | undefined) => {
      const value = variables[key.toLowerCase()];
      if (value) return value;
      return fallback !== undefined && fallback !== "" ? fallback : match;
    },
  );
}

/** Every placeholder still visible after a render. Sending stops on these. */
export function unfilledPlaceholders(rendered: string): string[] {
  const found = rendered.match(/\{\{\s*[a-z][a-z0-9]*\s*(?::\s*"[^"]*")?\s*\}\}/gi) ?? [];
  return [...new Set(found.map((match) => match.replace(/\s+/g, "")))];
}
