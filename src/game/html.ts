// Escaping for text placed in HTML strings: element content and double-quoted attribute values.
const ENTITY: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

export const esc = (s: string | number | null | undefined): string =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ENTITY[c]);
