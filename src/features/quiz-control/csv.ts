/** Quote every field; neutralize spreadsheet formulas in untrusted text, including leading whitespace/control characters. */
export function quizCsvCell(
  value: string | number | boolean | null | undefined,
) {
  let text = value === null || value === undefined ? "" : String(value);
  if (typeof value === "string" && /^[\s\p{Cc}\p{Cf}]*[=+\-@]/u.test(text))
    text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}
export function quizCsvDocument(
  rows: readonly (readonly (string | number | boolean | null | undefined)[])[],
) {
  return (
    "\uFEFF" +
    rows.map((row) => row.map(quizCsvCell).join(",")).join("\r\n") +
    "\r\n"
  );
}
