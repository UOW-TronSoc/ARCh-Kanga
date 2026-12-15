import type { CameraDescriptor } from './types';

export const mockCameras: readonly CameraDescriptor[] = [
  { id: 'front-nav', label: 'Front navigation', health: 'standby', capabilities: [], whepPath: 'cam01' },
  { id: 'rear-nav', label: 'Rear navigation', health: 'standby', capabilities: [], whepPath: 'cam02' },
  { id: 'payload', label: 'Payload', health: 'standby', capabilities: [] },
];
