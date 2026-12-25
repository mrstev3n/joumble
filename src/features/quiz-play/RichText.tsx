import { Fragment, type ReactNode } from "react";

/**
 * Light formatting for explanations, without HTML: blank lines separate
 * paragraphs, a single line break stays a line break, lines starting with
 * "- " or "• " form a bulleted list and **word** is bold. Everything else is
 * plain text, so nothing typed by an organizer can inject markup.
 */
function inline(text: string): ReactNode[] {
  return text
    .split(/(\*\*[^*\n]+\*\*)/g)
    .map((part, i) =>
      /^\*\*[^*\n]+\*\*$/.test(part) ? (
        <strong key={i}>{part.slice(2, -2)}</strong>
      ) : (
        <Fragment key={i}>{part}</Fragment>
      ),
    );
}

const bullet = /^\s*[-•]\s+/;

type Block = { list: boolean; lines: string[] };

/** Consecutive bullet lines form a list; the other lines form paragraphs. */
function blocks(text: string): Block[] {
  const out: Block[] = [];
  for (const raw of text.replace(/\r\n?/g, "\n").trim().split("\n")) {
    if (!raw.trim()) {
      out.push({ list: false, lines: [] });
      continue;
    }
    const list = bullet.test(raw);
    const last = out[out.length - 1];
    if (last && last.lines.length && last.list === list) last.lines.push(raw);
    else out.push({ list, lines: [raw] });
  }
  return out.filter((b) => b.lines.length);
}

export function RichText({ text }: { text: string }) {
  return (
    <div className="rich-text" dir="auto">
      {blocks(text).map((block, b) =>
        block.list ? (
          <ul key={b}>
            {block.lines.map((line, i) => (
              <li key={i}>{inline(line.replace(bullet, ""))}</li>
            ))}
          </ul>
        ) : (
          <p key={b}>
            {block.lines.map((line, i) => (
              <Fragment key={i}>
                {i > 0 && <br />}
                {inline(line)}
              </Fragment>
            ))}
          </p>
        ),
      )}
    </div>
  );
}
