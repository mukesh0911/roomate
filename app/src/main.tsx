import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './index.css';
// Firebase initializes on import — no provider wrapper needed
import '@/lib/firebase';
import App from './App.tsx';
import { initializeErrorMonitoring } from '@/lib/errorMonitoring';

void initializeErrorMonitoring().catch(() => console.warn('Browser error reporting could not start.'));
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);

// Register Background Service Worker for Instant In-App & Push Notifications
if (typeof window !== 'undefined' && 'serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
      console.warn('Service worker registration note:', err);
    });
  });
}
