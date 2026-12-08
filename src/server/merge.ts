/** What merge fields read from a contact. */
export interface MergeSource {
  firstName: string;
  title: string;
  company: string | null;
}

/** Fills {{first_name}}, {{company}} and {{title}}; unknown fields stay as written. */
export function renderMergeFields(template: string, source: MergeSource): string {
  const values: Record<string, string> = {
    first_name: source.firstName,
    company: source.company ?? "",
    title: source.title,
  };
  return template.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (match, name: string) =>
    name in values ? values[name]! : match,
  );
}

/** A sent email's text: the body, then the way to stop further mail. */
export function withUnsubscribeLink(body: string, link: string): string {
  return `${body.trimEnd()}\n\n--\nUnsubscribe: ${link}\n`;
}
