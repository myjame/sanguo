import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';

const root = document.getElementById('root');
if (!root) throw new Error('无法找到网页游戏的挂载节点。');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if (import.meta.env.PROD && location.protocol !== 'file:' && 'serviceWorker' in navigator) {
  const workerUrl = new URL('sw.js', location.href);
  void navigator.serviceWorker.register(workerUrl).catch(() => undefined);
}
