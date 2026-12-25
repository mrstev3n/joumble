import { Fragment } from "react";
import { Link } from "react-router";
import type { Block, Inline } from "./markup.ts";

/** Renders a parsed article. Help links can be intercepted, to stay in the side panel. */
export function ArticleBody({
  blocks,
  headingLevel = 2,
  onHelpLink,
}: {
  blocks: Block[];
  headingLevel?: 2 | 3;
  onHelpLink?: (article: string, section?: string) => void;
}) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const inline = (parts: Inline[]) =>
    parts.map((part, index) => {
      if (!("href" in part))
        return <Fragment key={index}>{part.text}</Fragment>;
      const help = part.href.match(/^\/aide\/([a-z0-9-]+)(?:#([a-z0-9-]+))?$/);
      if (help && onHelpLink)
        return (
          <a
            key={index}
            href={part.href}
            onClick={(event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey) return;
              event.preventDefault();
              onHelpLink(help[1], help[2]);
            }}
          >
            {part.text}
          </a>
        );
      return part.href.startsWith("/") ? (
        <Link key={index} to={part.href}>
          {part.text}
        </Link>
      ) : (
        <a key={index} href={part.href} rel="noreferrer">
          {part.text}
        </a>
      );
    });
  return (
    <>
      {blocks.map((block, index) =>
        block.kind === "heading" ? (
          <Heading key={index} id={block.id} tabIndex={-1}>
            {block.text}
          </Heading>
        ) : block.kind === "paragraph" ? (
          <p key={index}>{inline(block.content)}</p>
        ) : (
          <ul key={index}>
            {block.items.map((item, i) => (
              <li key={i}>{inline(item)}</li>
            ))}
          </ul>
        ),
      )}
    </>
  );
}
