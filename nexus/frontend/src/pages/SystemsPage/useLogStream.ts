import { useEffect, useState } from 'react';
import type { LogRecord, LogSource } from './logRecords';

type StreamStatus = 'Connecting…' | 'Live' | 'Reconnecting…' | 'ROS unavailable' | 'Session required';

interface StreamState {
  source: LogSource;
  records: LogRecord[];
  status: StreamStatus;
}

type LogFrame = { type: 'snapshot' | 'append'; records: LogRecord[]; available: boolean }
  | { type: 'status'; available: boolean };

const limits = { ros: 4000, http: 2000 };

function initialState(source: LogSource): StreamState {
  return { source, records: [], status: 'Connecting…' };
}

export function useLogStream(source: LogSource, live: boolean) {
  const [state, setState] = useState(() => initialState(source));

  useEffect(() => {
    if (!live) return;
    let active = true;
    let retry: number | undefined;
    let socket: WebSocket;
    const url = new URL(`/ws/logs/${source}`, window.location.href);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    setState(initialState(source));

    function connect() {
      socket = new WebSocket(url);
      socket.onmessage = (event) => {
        if (!active) return;
        const frame: LogFrame = JSON.parse(event.data);
        setState((current) => {
          let records = current.records;
          if (frame.type === 'snapshot') records = frame.records;
          if (frame.type === 'append') records = [...records, ...frame.records].slice(-limits[source]);
          return { source, records, status: frame.available ? 'Live' : 'ROS unavailable' };
        });
      };
      socket.onclose = (event) => {
        if (!active) return;
        const denied = event.code === 1008;
        setState((current) => ({ ...current, status: denied ? 'Session required' : 'Reconnecting…' }));
        if (!denied) retry = window.setTimeout(connect, 1500);
      };
    }

    connect();
    return () => {
      active = false;
      window.clearTimeout(retry);
      socket.close();
    };
  }, [source, live]);

  return state.source === source ? state : initialState(source);
}
