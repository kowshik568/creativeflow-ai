/**
 * Pure, incremental Server-Sent Events (SSE) parser for CREATIVEFLOW streams.
 * Handles chunk boundaries, CRLF/LF line endings, multi-line data frames,
 * comment keep-alives, and EOF trailing buffer flushes without dropping final events.
 */

export interface SseFrame {
  event: string;
  data: string;
}

export interface SseParser {
  feed: (chunk: string) => SseFrame[];
  flush: () => SseFrame[];
}

export function createSseParser(): SseParser {
  let buffer = '';
  let currentEvent = 'message';
  let dataLines: string[] = [];

  const emitPendingFrame = (frames: SseFrame[]) => {
    if (dataLines.length === 0) {
      currentEvent = 'message';
      return;
    }
    frames.push({
      event: currentEvent,
      data: dataLines.join('\n'),
    });
    currentEvent = 'message';
    dataLines = [];
  };

  const processLine = (line: string, frames: SseFrame[]) => {
    if (line === '') {
      emitPendingFrame(frames);
      return;
    }
    // Ignore SSE comment keep-alives (lines starting with ':')
    if (line.startsWith(':')) {
      return;
    }
    if (line.startsWith('event:')) {
      currentEvent = line.slice(6).trim() || 'message';
      return;
    }
    if (line.startsWith('data:')) {
      const value = line.slice(5);
      // Per SSE spec, strip a single leading space after ':' if present
      dataLines.push(value.startsWith(' ') ? value.slice(1) : value);
    }
  };

  return {
    feed(chunk: string): SseFrame[] {
      const frames: SseFrame[] = [];
      if (!chunk) return frames;

      buffer += chunk.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        processLine(line, frames);
      }

      return frames;
    },

    flush(): SseFrame[] {
      const frames: SseFrame[] = [];
      if (buffer.length > 0) {
        processLine(buffer, frames);
        buffer = '';
      }
      emitPendingFrame(frames);
      return frames;
    },
  };
}
