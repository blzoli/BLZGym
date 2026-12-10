// Frame the top-level object and its record arrays. JSON.parse validates each
// bounded value, including all of its nested JSON syntax.
const sections = new Set(['workouts', 'sessions', 'exercises', 'bodyWeights', 'muscleSoreness']);
export const maxBackupRecordLength = 2 * 1024 * 1024;
const invalidJson = () => new Error('The file does not contain valid backup JSON.');
const whitespace = (char: string) => char === ' ' || char === '\n' || char === '\r' || char === '\t';

type State = 'start' | 'firstKey' | 'key' | 'colon' | 'property' | 'firstEntry' | 'entry' | 'entryEnd' | 'propertyEnd' | 'end';

export async function* readBackupJson(chunks: AsyncIterable<string>) {
  let state: State = 'start';
  let key = '';
  let index = 0;
  const keys = new Set<string>();
  let parts: string[] = [];
  let length = 0;
  let depth = 0;
  let quoted = false;
  let escaped = false;

  function append(text: string) {
    length += text.length;
    if (length > maxBackupRecordLength) throw new Error('A backup record exceeds the 2 MiB text limit.');
    if (text) parts.push(text);
  }

  for await (const chunk of chunks) {
    let start = length ? 0 : -1;
    for (let offset = 0; offset < chunk.length; offset++) {
      const char = chunk[offset];
      if (start >= 0) {
        if (quoted) {
          if (escaped) escaped = false;
          else if (char === '\\') escaped = true;
          else if (char === '"') quoted = false;
          continue;
        }
        if (depth > 0) {
          if (char === '"') quoted = true;
          if (char === '{' || char === '[') {
            if (++depth > 32) throw invalidJson();
          } else if (char === '}' || char === ']') depth--;
          continue;
        }
        if (!whitespace(char) && char !== ',' && char !== ']' && char !== '}' && char !== ':') continue;
        append(chunk.slice(start, offset));
        let value: unknown;
        try {
          value = JSON.parse(parts.join(''));
        } catch {
          throw invalidJson();
        }
        parts = [];
        length = 0;
        start = -1;
        if (state === 'key' || state === 'firstKey') {
          if (typeof value !== 'string' || keys.has(value) || keys.size >= 128 || value.length > 256) throw invalidJson();
          key = value;
          keys.add(key);
          state = 'colon';
        } else if (state === 'entry' || state === 'firstEntry') {
          yield { key, index: index++, value };
          state = 'entryEnd';
        } else {
          yield { key, index: null, value };
          state = 'propertyEnd';
        }
      }

      if (whitespace(char)) continue;
      if (state === 'start' && char === '{') state = 'firstKey';
      else if ((state === 'firstKey' || state === 'propertyEnd') && char === '}') state = 'end';
      else if (state === 'propertyEnd' && char === ',') state = 'key';
      else if (state === 'colon' && char === ':') state = 'property';
      else if ((state === 'firstEntry' || state === 'entryEnd') && char === ']') state = 'propertyEnd';
      else if (state === 'entryEnd' && char === ',') state = 'entry';
      else if (state === 'property' && sections.has(key)) {
        if (char !== '[') throw invalidJson();
        index = 0;
        state = 'firstEntry';
      } else if (state === 'firstKey' || state === 'key' || state === 'firstEntry' || state === 'entry' || state === 'property') {
        if ((state === 'firstKey' || state === 'key') && char !== '"') throw invalidJson();
        if (char === '}' || char === ']' || char === ',' || char === ':') throw invalidJson();
        quoted = char === '"';
        depth = char === '{' || char === '[' ? 1 : 0;
        start = offset;
      } else throw invalidJson();
    }
    if (start >= 0) append(chunk.slice(start));
  }
  if (state !== 'end') throw invalidJson();
}
