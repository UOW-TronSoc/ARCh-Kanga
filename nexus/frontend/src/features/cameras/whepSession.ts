const iceWaitMs = 1500;
const disconnectGraceMs = 2000;

function gatherIce(pc: RTCPeerConnection, signal: AbortSignal): Promise<void> {
  if (pc.iceGatheringState === 'complete' || signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const finish = () => {
      window.clearTimeout(timer);
      pc.removeEventListener('icegatheringstatechange', onState);
      resolve();
    };
    const onState = () => {
      if (pc.iceGatheringState === 'complete') finish();
    };
    const timer = window.setTimeout(finish, iceWaitMs);
    signal.addEventListener('abort', finish, { once: true });
    pc.addEventListener('icegatheringstatechange', onState);
  });
}

/** Play a MediaMTX WHEP resource into `video`. Resolves when the caller aborts. */
export function startWhep(
  url: string,
  video: HTMLVideoElement,
  signal: AbortSignal,
  onLive: () => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    let pc: RTCPeerConnection;
    try {
      pc = new RTCPeerConnection();
    } catch (error) {
      reject(error);
      return;
    }

    let settled = false;
    let disconnectTimer = 0;
    const finish = (error?: unknown) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(disconnectTimer);
      pc.close();
      video.srcObject = null;
      if (error === undefined) resolve();
      else reject(error);
    };

    signal.addEventListener('abort', () => finish(), { once: true });
    pc.addEventListener('connectionstatechange', () => {
      if (settled) return;
      if (pc.connectionState === 'connected') {
        window.clearTimeout(disconnectTimer);
        onLive();
      } else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        finish(new Error(`WebRTC ${pc.connectionState}`));
      } else if (pc.connectionState === 'disconnected') {
        window.clearTimeout(disconnectTimer);
        disconnectTimer = window.setTimeout(() => {
          if (!settled && pc.connectionState === 'disconnected') finish(new Error('WebRTC disconnected'));
        }, disconnectGraceMs);
      }
    });

    const stream = new MediaStream();
    pc.ontrack = (event) => {
      event.track.addEventListener('ended', () => finish(new Error('video track ended')));
      stream.addTrack(event.track);
      video.srcObject = stream;
      void video.play().catch(() => undefined);
    };
    video.addEventListener('playing', () => onLive(), { once: true });

    void (async () => {
      try {
        pc.addTransceiver('video', { direction: 'recvonly' });
        const offer = await pc.createOffer();
        if (signal.aborted) return;
        await pc.setLocalDescription(offer);
        await gatherIce(pc, signal);
        if (signal.aborted) return;
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/sdp' },
          body: pc.localDescription?.sdp ?? '',
          signal,
        });
        if (!response.ok) throw new Error(`WHEP request failed (${response.status})`);
        const answer = await response.text();
        if (signal.aborted) return;
        await pc.setRemoteDescription({ type: 'answer', sdp: answer });
      } catch (error) {
        if (!signal.aborted) finish(error);
      }
    })();
  });
}

export function whepUrl(path: string): string {
  const host = window.location.hostname || '127.0.0.1';
  return `http://${host}:8889/${path}/whep`;
}
