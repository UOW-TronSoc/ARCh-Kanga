import { useState } from 'react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PanelActionsContext } from '../panels/panelActionsContext';
import { CameraFeedContent, videoFrameStyle } from './CameraFeedContent';

vi.mock('./whepSession', () => ({
  whepUrl: (path: string) => `http://127.0.0.1:8889/${path}/whep`,
  startWhep: vi.fn((_url: string, _video: HTMLVideoElement, _signal: AbortSignal, onLive: () => void) => {
    onLive();
    return new Promise(() => undefined);
  }),
}));

function Harness() {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  return (
    <PanelActionsContext.Provider value={target}>
      <div ref={setTarget} />
      <CameraFeedContent
        camera={{ id: 'front-nav', label: 'Front navigation', health: 'standby', capabilities: [], whepPath: 'cam01' }}
        size="inset"
        active
      />
    </PanelActionsContext.Provider>
  );
}

describe('CameraFeedContent rotation', () => {
  afterEach(() => {
    window.localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('covers the panel with a sideways frame', () => {
    const style = videoFrameStyle(90, { width: 320, height: 180 }, { width: 2592, height: 1944 });
    expect(style.transform).toBe('translate(-50%, -50%) rotate(90deg)');
    expect(style.height).toBeCloseTo(320);
    expect(style.width).toBeCloseTo(2592 * (320 / 1944));
  });

  it('covers the panel with an upright frame', () => {
    const style = videoFrameStyle(0, { width: 320, height: 180 }, { width: 2592, height: 1944 });
    expect(style.width).toBeCloseTo(320);
    expect(style.height).toBeCloseTo(1944 * (320 / 2592));
  });

  it('rotates the view a quarter turn on each click', async () => {
    vi.stubGlobal('RTCPeerConnection', class RTCPeerConnection {});
    const user = userEvent.setup();
    render(<Harness />);
    const video = document.querySelector('video');
    expect(video).toHaveStyle({ transform: 'translate(-50%, -50%) rotate(0deg)' });
    expect(screen.getByRole('button', { name: 'Rotate Front navigation camera' })).toHaveTextContent('Rotate camera');
    await user.click(screen.getByRole('button', { name: 'Rotate Front navigation camera' }));
    expect(video).toHaveStyle({ transform: 'translate(-50%, -50%) rotate(90deg)' });
    expect(window.localStorage.getItem('nexus.camera-rotation')).toBe(JSON.stringify({ 'front-nav': 90 }));
  });

  it('restores each camera angle after a refresh', () => {
    window.localStorage.setItem('nexus.camera-rotation', JSON.stringify({ 'front-nav': 180, 'rear-nav': 90 }));
    vi.stubGlobal('RTCPeerConnection', class RTCPeerConnection {});
    render(<Harness />);
    expect(document.querySelector('video')).toHaveStyle({ transform: 'translate(-50%, -50%) rotate(180deg)' });
  });

  it('shows Rotate camera only while the panel is hovered', () => {
    vi.stubGlobal('RTCPeerConnection', class RTCPeerConnection {});
    render(
      <section aria-label="Inset 1: Front navigation">
        <Harness />
      </section>,
    );
    const button = screen.getByRole('button', { name: 'Rotate Front navigation camera' });
    expect(button).toHaveTextContent('Rotate camera');
    expect(button).toHaveAttribute('data-visible', 'false');
    act(() => {
      document.querySelector('section')?.dispatchEvent(new Event('pointerenter'));
    });
    expect(button).toHaveAttribute('data-visible', 'true');
    act(() => {
      document.querySelector('section')?.dispatchEvent(new Event('pointerleave'));
    });
    expect(button).toHaveAttribute('data-visible', 'false');
  });
});
