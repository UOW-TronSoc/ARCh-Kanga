import type { PropsWithChildren } from 'react';
import { PanelLayoutView } from '../../features/panels/PanelLayoutView';
import { roverLayout } from '../../features/panels/layouts';
import { TelemetryRail } from '../../features/telemetry/TelemetryRail';
import styles from './RoverPage.module.css';

const MAIN_SLOT = 'main';

export function RoverPage({ children }: PropsWithChildren) {
  return (
    <div className={styles.page}>
      <div className={styles.workspace}>
        <PanelLayoutView
          layout={roverLayout}
          className={styles.views}
          mainSlotId={MAIN_SLOT}
          sizeFor={(slot) => (slot.id === MAIN_SLOT ? 'main' : 'inset')}
          slotClassName={(slot) => (slot.id === MAIN_SLOT ? styles.mainView : styles.insetView)}
        />
        <div className={styles.sidebar}>
          <TelemetryRail />
          {children}
        </div>
      </div>
    </div>
  );
}
