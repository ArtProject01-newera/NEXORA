import React from 'react';
import { useLauncher } from '../../context/LauncherContext';
import { WindowsEnginePanel } from './WindowsEnginePanel';

/**
 * Standalone window wrapper for the single canonical WindowsEnginePanel.
 * Legacy 18-tab duplicate Windows Engine UI has been removed completely.
 */
export const WindowsEngineApp: React.FC<{ initialTab?: string }> = () => {
  const { showToast } = useLauncher();
  return <WindowsEnginePanel onNotify={showToast} />;
};
