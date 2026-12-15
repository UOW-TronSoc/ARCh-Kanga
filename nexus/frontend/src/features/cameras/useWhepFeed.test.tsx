import { act, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useWhepFeed } from './useWhepFeed';

const startWhep = vi.hoisted(() => vi.fn());

vi.mock('./whepSession', () => ({
  startWhep,
}));

function Probe({ url }: { url: string | null }) {
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const health = useWhepFeed(url, video);
  return (
    <div>
      <video ref={setVideo} />
      <span>{health}</span>
    </div>
  );
}

describe('useWhepFeed', () => {
  afterEach(() => {
    startWhep.mockReset();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('reconnects after the playback session fails', async () => {
    vi.stubGlobal('RTCPeerConnection', class RTCPeerConnection {});
    vi.useFakeTimers();
    let fail = () => {};
    startWhep.mockImplementation((_url: string, _video: HTMLVideoElement, _signal: AbortSignal, onLive: () => void) => {
      onLive();
      return new Promise<void>((_resolve, reject) => {
        fail = () => reject(new Error('dropped'));
      });
    });

    render(<Probe url="http://127.0.0.1:8889/cam01/whep" />);
    expect(screen.getByText('live')).toBeVisible();
    expect(startWhep).toHaveBeenCalledTimes(1);

    await act(async () => {
      fail();
      await Promise.resolve();
    });
    expect(screen.getByText('unavailable')).toBeVisible();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(startWhep).toHaveBeenCalledTimes(2);
    expect(screen.getByText('live')).toBeVisible();
  });
});
