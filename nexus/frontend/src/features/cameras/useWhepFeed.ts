import { useEffect, useState } from 'react';
import type { CameraHealth } from './types';
import { startWhep } from './whepSession';

const retryCapMs = 5000;

/** Keep a WHEP playback session up, opening a new one after the link drops. */
export function useWhepFeed(url: string | null, video: HTMLVideoElement | null): CameraHealth {
  const [health, setHealth] = useState<CameraHealth>(url ? 'standby' : 'unavailable');

  useEffect(() => {
    if (!url || !video || typeof RTCPeerConnection === 'undefined') {
      setHealth(url ? 'standby' : 'unavailable');
      return undefined;
    }

    const stopped = new AbortController();
    let retry = 0;
    let timer = 0;

    const connect = () => {
      if (stopped.signal.aborted) return;
      setHealth('standby');
      void startWhep(url, video, stopped.signal, () => {
        if (stopped.signal.aborted) return;
        retry = 0;
        setHealth('live');
      }).then(() => undefined, () => {
        if (stopped.signal.aborted) return;
        setHealth('unavailable');
        const delay = Math.min(retryCapMs, 1000 * 2 ** Math.min(retry, 2));
        retry += 1;
        timer = window.setTimeout(connect, delay);
      });
    };

    connect();
    return () => {
      stopped.abort();
      window.clearTimeout(timer);
    };
  }, [url, video]);

  return health;
}
