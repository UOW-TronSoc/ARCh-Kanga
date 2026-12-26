import { memo, useLayoutEffect, useRef, type TextareaHTMLAttributes } from 'react';
import styles from './CommissioningPage.module.css';

type Language = 'yaml' | 'python';

// Commissioning accepts YAML scalar settings and Python motor assignments.
// Preserve all whitespace and incomplete edits in the mirror.
function highlight(line: string, index: number, language: Language) {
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
    <span key={index}>
      {index > 0 && '\n'}
      {key && <>{key[1]}<span className={python || scalar ? styles.key : styles.section}>{key[2]}</span>{key[3]}</>}
      {value && <span className={key ? tone : undefined}>{value}</span>}
      {start < rest.length && <span className={styles.comment}>{rest.slice(start)}</span>}
    </span>
  );
}

type EditorProps = TextareaHTMLAttributes<HTMLTextAreaElement> & { value: string; language: Language };

const HighlightedText = memo(function HighlightedText({ value, language }: Pick<EditorProps, 'value' | 'language'>) {
  return <>{value.split('\n').map((line, index) => highlight(line, index, language))}{value.endsWith('\n') && '\u200b'}</>;
});

export function ConfigEditor({ value, language, ...props }: EditorProps) {
  const input = useRef<HTMLTextAreaElement>(null);
  const mirror = useRef<HTMLSpanElement>(null);

  function syncScroll() {
    if (mirror.current && input.current) {
      mirror.current.scrollTop = input.current.scrollTop;
      mirror.current.scrollLeft = input.current.scrollLeft;
    }
  }
  useLayoutEffect(syncScroll, [value]);

  return (
    <span className={styles.editor}>
      <span className={styles.mirror} ref={mirror} aria-hidden="true"><HighlightedText value={value} language={language} /></span>
      <textarea {...props} ref={input} value={value} onScroll={syncScroll} />
    </span>
  );
}
