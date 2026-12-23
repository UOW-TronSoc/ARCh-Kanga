import { useEffect, useState } from 'react';
import { RotateCw, VideoOff, X } from 'lucide-react';
import { useCameraRotation } from '../../features/cameras/cameraRotation';
import { useVideoFrame } from '../../features/cameras/CameraFeedContent';
import { gridShape, stationCameras, type StationCamera } from '../../features/cameras/stationCameras';
import type { CameraHealth } from '../../features/cameras/types';
import { useWhepFeed } from '../../features/cameras/useWhepFeed';
import { whepUrl } from '../../features/cameras/whepSession';
import styles from './CameraStationPage.module.css';

const counts = Array.from({ length: 16 }, (_, index) => index + 1);

const statusLabel: Record<CameraHealth, string> = {
  live: 'LIVE',
  standby: 'CONNECTING',
  unavailable: 'OFFLINE',
};

function CameraTile({
  camera,
  expanded,
  onExpand,
  onClose,
}: {
  camera: StationCamera;
  expanded: boolean;
  onExpand: (camera: StationCamera) => void;
  onClose: () => void;
}) {
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const [hovered, setHovered] = useState(false);
  const streamUrl = camera.whepPath ? whepUrl(camera.whepPath) : null;
  const showVideo = Boolean(streamUrl) && typeof RTCPeerConnection !== 'undefined';
  const health = useWhepFeed(streamUrl, showVideo ? video : null);
  const [rotation, rotate] = useCameraRotation(camera.id);
  const frameStyle = useVideoFrame(showVideo ? video : null, rotation);
  const name = `Camera ${camera.number}, ${camera.label}`;

  useEffect(() => {
    if (!expanded) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expanded, onClose]);

  return (
    <div
      className={styles.cell}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
    >
      {expanded && <div className={styles.held}>{camera.label}</div>}
      {expanded && <div className={styles.scrim} />}
      <article
        className={`${styles.tile} ${expanded ? styles.expanded : ''}`}
        role={expanded ? 'dialog' : undefined}
        aria-modal={expanded || undefined}
        aria-label={expanded ? name : undefined}
      >
        {!expanded && (
          <button type="button" className={styles.open} aria-label={name} onClick={() => onExpand(camera)} />
        )}
        {showVideo && <video ref={setVideo} className={styles.video} style={frameStyle} muted autoPlay playsInline />}
        {health !== 'live' && (
          <div className={styles.offline} style={showVideo ? undefined : { transform: `rotate(${rotation}deg)` }}>
            <VideoOff size={22} strokeWidth={1.6} />
            <strong>{health === 'standby' ? 'Connecting' : 'Offline'}</strong>
          </div>
        )}
        <div className={styles.hud}>
          <header>
            <span className={styles.identity}>
              <span className={styles.number}>CAM {String(camera.number).padStart(2, '0')}</span>
              <span className={styles.name}>{camera.label}</span>
              <span className={styles.ip}>{camera.ip ?? '—'}</span>
            </span>
            <span className={styles.hudEnd}>
              {health === 'live' && (
                <button
                  type="button"
                  className={`${styles.rotate} ${hovered ? styles.rotateShown : ''}`}
                  aria-label={`Rotate camera ${camera.number}`}
                  data-visible={hovered ? 'true' : 'false'}
                  onClick={(event) => {
                    event.stopPropagation();
                    rotate();
                  }}
                >
                  <RotateCw size={15} />
                  <span>Rotate camera</span>
                </button>
              )}
              <span className={`${styles.status} ${styles[health]}`}><i />{statusLabel[health]}</span>
              {expanded && (
                <button
                  type="button"
                  className={styles.close}
                  aria-label="Close camera"
                  onClick={(event) => {
                    event.stopPropagation();
                    onClose();
                  }}
                >
                  <X size={16} />
                </button>
              )}
            </span>
          </header>
        </div>
      </article>
    </div>
  );
}

export function CameraStationPage() {
  const [count, setCount] = useState(6);
  const [expandedNumber, setExpandedNumber] = useState<number | null>(null);
  const shape = gridShape(count);
  const visible = stationCameras.slice(0, count);
  const expanded = expandedNumber === null ? null : visible.find((camera) => camera.number === expandedNumber) ?? null;

  useEffect(() => {
    if (expandedNumber !== null && expandedNumber > count) setExpandedNumber(null);
  }, [count, expandedNumber]);

  return (
    <section className={styles.page}>
      <header className={styles.toolbar}>
        <div className={styles.title}>
          <p>CAMERAS</p>
          <h1>Camera station</h1>
        </div>
        <label className={styles.count}>
          Grid
          <select aria-label="Camera grid" value={count} onChange={(event) => setCount(Number(event.target.value))}>
            {counts.map((value) => (
              <option key={value} value={value}>{value} {value === 1 ? 'camera' : 'cameras'}</option>
            ))}
          </select>
        </label>
      </header>
      <div
        className={styles.grid}
        style={{
          gridTemplateColumns: `repeat(${shape.columns}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${shape.rows}, minmax(0, 1fr))`,
        }}
      >
        {visible.map((camera) => (
          <CameraTile
            key={camera.number}
            camera={camera}
            expanded={expanded?.number === camera.number}
            onExpand={(next) => setExpandedNumber(next.number)}
            onClose={() => setExpandedNumber(null)}
          />
        ))}
      </div>
    </section>
  );
}
