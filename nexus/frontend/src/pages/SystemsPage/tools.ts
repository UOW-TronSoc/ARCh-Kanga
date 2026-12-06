import { FileText, SlidersHorizontal } from 'lucide-react';

export const LOGS_PATH = '/systems/logs';
export const COMMISSIONING_PATH = '/systems/commissioning';

export const systemsTools = [
  { path: LOGS_PATH, label: 'Logs', icon: FileText },
  { path: COMMISSIONING_PATH, label: 'Commissioning', icon: SlidersHorizontal },
];
