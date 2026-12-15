import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import PwaAnnouncement from './PwaAnnouncement.jsx';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <PwaAnnouncement />
    <App />
  </React.StrictMode>
);
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register(import.meta.env.BASE_URL + 'dmis-sw.js').catch(() => {});
}
