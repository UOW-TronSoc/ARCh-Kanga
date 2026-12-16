import { useEffect, useState } from 'react';

export const rotationStorageKey = 'nexus.camera-rotation';
const rotationEventName = 'nexus-camera-rotation';
const quarterTurns = [0, 90, 180, 270] as const;

export function readRotation(cameraId: string): number {
  try {
    const stored = JSON.parse(window.localStorage.getItem(rotationStorageKey) ?? '{}') as Record<string, unknown>;
    const value = stored[cameraId];
    return quarterTurns.includes(value as (typeof quarterTurns)[number]) ? Number(value) : 0;
  } catch {
    return 0;
  }
}

export function writeRotation(cameraId: string, rotation: number) {
  try {
    const stored = JSON.parse(window.localStorage.getItem(rotationStorageKey) ?? '{}') as Record<string, number>;
    stored[cameraId] = rotation;
    window.localStorage.setItem(rotationStorageKey, JSON.stringify(stored));
  } catch {
    // Private mode and a full disk leave the angle in memory for this visit.
  }
  window.dispatchEvent(new CustomEvent(rotationEventName, { detail: { id: cameraId, rotation } }));
}

/** Quarter-turn angle shared by the rover panels and the camera station. */
export function useCameraRotation(cameraId: string): [number, () => void] {
  const [rotation, setRotation] = useState(() => readRotation(cameraId));

  useEffect(() => {
    const apply = (id: string | undefined, next: number | undefined) => {
      if (id === cameraId && quarterTurns.includes(next as (typeof quarterTurns)[number])) setRotation(Number(next));
    };
    const onTurn = (event: Event) => {
      const detail = (event as CustomEvent<{ id?: string; rotation?: number }>).detail;
      apply(detail?.id, detail?.rotation);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === rotationStorageKey || event.key === null) setRotation(readRotation(cameraId));
    };
    window.addEventListener(rotationEventName, onTurn);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(rotationEventName, onTurn);
      window.removeEventListener('storage', onStorage);
    };
  }, [cameraId]);

  const rotate = () => {
    const next = (readRotation(cameraId) + 90) % 360;
    writeRotation(cameraId, next);
  };

  return [rotation, rotate];
}
