import { Fragment, type ReactNode } from 'react';

interface FormattedTextProps {
  text: string;
}

/**
 * Safely renders common Markdown formatting (headings, bullet/numbered lists,
 * bold text, and inline code) as pure React nodes with zero HTML injection.
 */
function renderInline(line: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = tokenRegex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(
        <Fragment key={`${keyPrefix}-t-${idx++}`}>
          {line.slice(lastIndex, match.index)}
        </Fragment>,
      );
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong
          key={`${keyPrefix}-b-${idx++}`}
          className="font-semibold text-[#F4F4F5]"
        >
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={`${keyPrefix}-c-${idx++}`}
          className="rounded border border-white/[0.06] bg-[#18181B] px-1.5 py-0.5 font-mono text-[13px] text-[#93C5FD]"
        >
          {token.slice(1, -1)}
        </code>,
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < line.length) {
    nodes.push(
      <Fragment key={`${keyPrefix}-e-${idx++}`}>
        {line.slice(lastIndex)}
      </Fragment>,
    );
  }

  return nodes;
}

export function FormattedText({ text }: FormattedTextProps) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Heading (#, ##, ###)
    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = headingMatch[2];
      blocks.push(
        <p
          key={`h-${i}`}
          className={
            level === 1
              ? 'text-base font-semibold tracking-tight text-[#F4F4F5]'
              : 'text-[14.5px] font-semibold text-[#F4F4F5]'
          }
        >
          {renderInline(content, `h-${i}`)}
        </p>,
      );
      i++;
      continue;
    }

    // Unordered list (- or *)
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      const startIdx = i;
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul
          key={`ul-${startIdx}`}
          className="list-disc space-y-1.5 pl-5 text-[#E4E4E7] marker:text-[#60A5FA]"
        >
          {items.map((item, idx) => (
            <li key={`uli-${startIdx}-${idx}`} className="leading-[1.65]">
              {renderInline(item, `uli-${startIdx}-${idx}`)}
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    // Ordered list (1. 2. ...)
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      const startIdx = i;
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      blocks.push(
        <ol
          key={`ol-${startIdx}`}
          className="list-decimal space-y-1.5 pl-5 text-[#E4E4E7] marker:font-mono marker:text-xs marker:text-[#60A5FA]"
        >
          {items.map((item, idx) => (
            <li key={`oli-${startIdx}-${idx}`} className="leading-[1.65]">
              {renderInline(item, `oli-${startIdx}-${idx}`)}
            </li>
          ))}
        </ol>,
      );
      continue;
    }

    // Regular paragraph (group consecutive non-empty plain lines)
    const paraLines: string[] = [];
    const startIdx = i;
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,3})\s+/.test(lines[i].trim()) &&
      !/^[-*]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i]);
      i++;
    }

    blocks.push(
      <p key={`p-${startIdx}`} className="leading-[1.68] text-[#E4E4E7]">
        {paraLines.map((pl, idx) => (
          <Fragment key={`pl-${startIdx}-${idx}`}>
            {idx > 0 && <br />}
            {renderInline(pl, `pl-${startIdx}-${idx}`)}
          </Fragment>
        ))}
      </p>,
    );
  }

  return <div className="max-w-[68ch] space-y-2.5 text-[15px]">{blocks}</div>;
}
