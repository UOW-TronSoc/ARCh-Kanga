import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { RotateCw } from 'lucide-react';
import { PanelActions } from '../panels/PanelActions';
import type { PanelContentProps } from '../panels/types';
import type { CameraDescriptor, CameraHealth } from './types';
import { useCameraRotation } from './cameraRotation';
import { useWhepFeed } from './useWhepFeed';
import { whepUrl } from './whepSession';
import styles from './CameraFeedContent.module.css';

const signalLabels: Record<CameraHealth, string> = {
  live: 'LIVE',
  standby: 'CONNECTING',
  unavailable: 'RECONNECTING',
};

export function videoFrameStyle(
  rotation: number,
  container: { width: number; height: number },
  frame: { width: number; height: number },
): CSSProperties {
  const turn = ((rotation % 360) + 360) % 360;
  const transform = `translate(-50%, -50%) rotate(${turn}deg)`;
  if (!container.width || !container.height || !frame.width || !frame.height) return { transform };
  const sideways = turn % 180 !== 0;
  const boxWidth = sideways ? frame.height : frame.width;
  const boxHeight = sideways ? frame.width : frame.height;
  const scale = Math.max(container.width / boxWidth, container.height / boxHeight);
  return { width: frame.width * scale, height: frame.height * scale, transform };
}

export function useVideoFrame(video: HTMLVideoElement | null, rotation: number): CSSProperties {
  const [container, setContainer] = useState({ width: 0, height: 0 });
  const [frame, setFrame] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const stage = video?.parentElement;
    if (!video || !stage) return undefined;
    const readStage = () => setContainer({ width: stage.clientWidth, height: stage.clientHeight });
    const readFrame = () => setFrame({ width: video.videoWidth, height: video.videoHeight });
    readStage();
    readFrame();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(readStage);
    observer?.observe(stage);
    video.addEventListener('loadedmetadata', readFrame);
    video.addEventListener('resize', readFrame);
    return () => {
      observer?.disconnect();
      video.removeEventListener('loadedmetadata', readFrame);
      video.removeEventListener('resize', readFrame);
    };
  }, [video]);

  return videoFrameStyle(rotation, container, frame);
}

export function CameraFeedContent({ camera }: PanelContentProps & { camera: CameraDescriptor }) {
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const [rotation, rotate] = useCameraRotation(camera.id);
  const streamUrl = camera.whepPath ? whepUrl(camera.whepPath) : null;
  const playback = useWhepFeed(streamUrl, video);
  const health = streamUrl ? playback : camera.health;
  const showVideo = Boolean(streamUrl) && typeof RTCPeerConnection !== 'undefined';
  const frameStyle = useVideoFrame(showVideo ? video : null, rotation);
  const feedRef = useRef<HTMLDivElement>(null);
  const [revealRotate, setRevealRotate] = useState(false);

  useEffect(() => {
    const panel = feedRef.current?.closest('section');
    if (!panel) {
      setRevealRotate(true);
      return undefined;
    }
    const show = () => setRevealRotate(true);
    const hide = () => setRevealRotate(false);
    panel.addEventListener('pointerenter', show);
    panel.addEventListener('pointerleave', hide);
    return () => {
      panel.removeEventListener('pointerenter', show);
      panel.removeEventListener('pointerleave', hide);
    };
  }, [showVideo]);

  return (
    <div ref={feedRef} className={styles.feed}>
      {showVideo
        ? <video ref={setVideo} className={styles.video} style={frameStyle} muted autoPlay playsInline />
        : <><span className={styles.grid} /><span className={styles.track} /></>}
      {health !== 'live' && <span className={styles.signal}>{signalLabels[health]}</span>}
      {health === 'live' && (
        <button className={`${styles.rotate} ${revealRotate ? styles.rotateShown : ''}`} type="button" aria-label={`Rotate ${camera.label} camera`} data-visible={revealRotate ? 'true' : 'false'} onClick={rotate}>
          <RotateCw size={15} />
          <span>Rotate camera</span>
        </button>
      )}
      <PanelActions>
        <span className={`${styles.health} ${styles[health]}`}><i />{health}</span>
      </PanelActions>
    </div>
  );
}
