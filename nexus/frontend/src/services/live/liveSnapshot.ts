import type { AppSnapshot } from '../../types';

export function createWaitingLiveSnapshot(): AppSnapshot {
  return {
    connection: {
      backendMode: 'live',
      phase: 'connecting',
      latencyMs: null,
      lastUpdate: null,
      stale: false,
    },
    safety: { drivestop: null, whsOnline: false, closedLoop: null, faults: [] },
    drive: { speedLimitPercent: 60, inputArmed: false },
    control: { role: 'observer', notice: null, error: null },
    rover: {
      sequence: 0,
      serverTimestamp: '',
      freshness: 'unavailable',
      battery: { percentage: null, currentDrawA: null },
      body: {
        positionM: { x: 0, y: 0, z: 0 },
        yawDeg: 0,
        rollDeg: null,
        pitchDeg: null,
        linearSpeedMps: null,
        yawRateDegS: null,
      },
      wheels: [],
      suspension: [],
      motors: [],
    },
  };
}
