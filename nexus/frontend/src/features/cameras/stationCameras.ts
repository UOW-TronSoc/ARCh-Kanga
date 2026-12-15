export interface StationCamera {
  number: number;
  /** Same id as the rover panel when this camera is shown there. */
  id: string;
  label: string;
  ip: string | null;
  /** MediaMTX path. Cameras without one stay on the offline placeholder. */
  whepPath: string | null;
}

export const stationCameras: readonly StationCamera[] = Array.from({ length: 16 }, (_, index) => {
  const number = index + 1;
  if (number === 1) return { number, id: 'front-nav', label: 'Front navigation', ip: '10.0.0.28', whepPath: 'cam01' };
  if (number === 2) return { number, id: 'rear-nav', label: 'Rear navigation', ip: '10.0.0.29', whepPath: 'cam02' };
  if (number === 3) return { number, id: 'payload', label: 'Payload', ip: null, whepPath: null };
  return { number, id: `camera-${number}`, label: `Camera ${number}`, ip: null, whepPath: null };
});

/** Columns and rows for a count of 1–16, keeping the grid close to square. */
export function gridShape(count: number): { columns: number; rows: number } {
  const size = Math.min(16, Math.max(1, count));
  const columns = Math.ceil(Math.sqrt(size));
  return { columns, rows: Math.ceil(size / columns) };
}
