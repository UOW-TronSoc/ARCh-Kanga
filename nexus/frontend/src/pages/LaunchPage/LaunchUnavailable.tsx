import { useId, useState } from 'react';
import styles from './LaunchUnavailable.module.css';

const agentCommand = 'ros2 launch kanga_launch_agent launch_agent.launch.py';

export function LaunchUnavailable({ error }: { error: string }) {
  const titleId = useId();
  const [copyFeedback, setCopyFeedback] = useState('');

  async function copyCommand(input: HTMLInputElement) {
    input.select();
    try {
      // The station can be served over HTTP on the rover LAN.
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(agentCommand);
      } else if (!document.execCommand('copy')) {
        throw new Error('Clipboard unavailable');
      }
      setCopyFeedback('Copied to clipboard');
    } catch {
      setCopyFeedback('Command selected. Press Ctrl+C or ⌘C to copy.');
    }
  }

  return (
    <section className={styles.unavailable} aria-labelledby={titleId}>
      <h2 id={titleId}>Can’t load launch profiles</h2>
      <p role="alert">{error}</p>
      <p>To start the agent in development, run this in the ROS container.</p>
      <input
        className={styles.command}
        aria-label="Launch agent command"
        readOnly
        spellCheck={false}
        value={agentCommand}
        onFocus={(event) => event.currentTarget.select()}
        onClick={(event) => void copyCommand(event.currentTarget)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') void copyCommand(event.currentTarget);
        }}
      />
      <p className={styles.copyFeedback} role="status">{copyFeedback || 'Click the command to copy it'}</p>
    </section>
  );
}
