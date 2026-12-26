import { memo, useLayoutEffect, useRef, useState, type KeyboardEvent, type TextareaHTMLAttributes } from 'react';
import styles from './CommissioningPage.module.css';

type Language = 'yaml' | 'python';

// Commissioning accepts YAML scalar settings and Python motor assignments.
// Preserve all whitespace and incomplete edits in the mirror.
function highlight(line: string, language: Language) {
  if (!line) return '\u200b';
  const python = language === 'python';
  const key = (python ? /^(\s*)([\w.]+)(\s*=\s*)/ : /^(\s*)([\w.-]+)(\s*:\s*)/).exec(line);
  const rest = key ? line.slice(key[0].length) : line;
  const comment = python ? /#/ : /(?:^|\s)#/;
  // Skip a quoted scalar, including escaped quotes and embedded hashes.
  const quoted = /^(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.|'')*')/.exec(rest);
  const offset = quoted ? quoted[0].length : /^["']/.test(rest) ? rest.length : 0;
  const match = comment.exec(rest.slice(offset));
  const start = match ? offset + match.index + match[0].length - 1 : rest.length;
  const value = rest.slice(0, start);
  const scalar = value.trim();
  const tone = /^(true|false)$/i.test(scalar) ? styles.boolean
    : /^[+-]?(?:(?:\d[\d_]*\.?[\d_]*|\.\d+)(?:e[+-]?\d+)?|math\.inf)$/i.test(scalar) ? styles.number
    : python && /^[A-Za-z_]\w*\.\w+$/.test(scalar) ? styles.section
    : styles.string;
  return (
    <>
      {key && <>{key[1]}<span className={python || scalar ? styles.key : styles.section}>{key[2]}</span>{key[3]}</>}
      {value && <span className={key ? tone : undefined}>{value}</span>}
      {start < rest.length && <span className={styles.comment}>{rest.slice(start)}</span>}
    </>
  );
}

interface EditorProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  value: string;
  original: string;
  language: Language;
  error?: string;
  onSave: () => void;
  onEdit: (value: string) => void;
}

const HighlightedText = memo(function HighlightedText({
  value, original, language, error, active,
}: Pick<EditorProps, 'value' | 'original' | 'language' | 'error'> & { active: number }) {
  const lines = value.split('\n');
  const saved = original.split('\n');
  const errorLine = Number(error?.match(/\bline (\d+)/i)?.[1]);
  // Inserting a line should leave the unchanged tail unmarked.
  let end = lines.length;
  let savedEnd = saved.length;
  while (end && savedEnd && lines[end - 1] === saved[savedEnd - 1]) {
    end--;
    savedEnd--;
  }
  return <>{lines.map((line, i) => (
    <span key={i} className={styles.line} data-line={i + 1} data-active={active === i}
      data-modified={i < end && line !== saved[i]} data-error={i + 1 === errorLine}>
      {highlight(line, language)}
    </span>
  ))}</>;
});

export function ConfigEditor({ value, original, language, error, onSave, onEdit, ...props }: EditorProps) {
  const input = useRef<HTMLTextAreaElement>(null);
  const mirror = useRef<HTMLSpanElement>(null);
  const escapeTab = useRef(false);
  const [active, setActive] = useState(0);

  function syncScroll() {
    if (mirror.current && input.current) {
      mirror.current.scrollTop = input.current.scrollTop;
      mirror.current.scrollLeft = input.current.scrollLeft;
    }
  }
  useLayoutEffect(syncScroll, [value]);

  function handleKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      if (!event.repeat && value !== original) onSave();
      return;
    }
    const navigate = escapeTab.current;
    escapeTab.current = event.key === 'Escape';
    // Escape then Tab moves forward, Shift+Tab moves back.
    if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
    const field = event.currentTarget;
    const before = value.slice(0, field.selectionStart);
    const indent = before.slice(before.lastIndexOf('\n') + 1).match(/^\s*/)?.[0];
    let insert: string;
    if (event.key === 'Tab' && !navigate && field.selectionStart === field.selectionEnd) {
      insert = language === 'yaml' ? '  ' : '    ';
    } else if (event.key === 'Enter' && indent) insert = '\n' + indent;
    else return;
    event.preventDefault();
    field.setRangeText(insert, field.selectionStart, field.selectionEnd, 'end');
    onEdit(field.value);
  }

  return (
    <span className={styles.editor}>
      <span className={styles.mirror} ref={mirror} aria-hidden="true">
        <HighlightedText value={value} original={original} language={language} active={active} error={error} />
      </span>
      <textarea {...props} ref={input} value={value} onScroll={syncScroll} onKeyDown={handleKey}
        onSelect={({ currentTarget }) => setActive(currentTarget.value.slice(0, currentTarget.selectionStart).split('\n').length - 1)}
        onChange={event => onEdit(event.target.value)} />
    </span>
  );
}
