import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { registerServiceWorker } from './lib/sw-register';
import './index.css';

// iframe の中では表示しない（Pages では frame-ancestors を指定できないため：ADR-0006）
if (window.top !== window.self) {
  document.body.textContent = 'このページは単独のタブで開いてください。';
} else {
  const root = document.getElementById('root');
  if (!root) throw new Error('#root がありません');
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  registerServiceWorker();
}
