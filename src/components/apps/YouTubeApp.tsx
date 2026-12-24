import React from 'react';
import { BrowserApp } from './BrowserApp';

/**
 * YouTube routes directly through the global Universal Browser Engine
 * (real https://www.youtube.com/ in Android Native WebView — no fake placeholder UI).
 */
export const YouTubeApp: React.FC<{ windowId?: string }> = ({ windowId }) => {
  return (
    <BrowserApp
      appId="youtube"
      initialUrl="https://www.youtube.com/"
      windowId={windowId}
      defaultTitle="YouTube"
    />
  );
};
