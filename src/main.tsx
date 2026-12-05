import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { useStore } from './store/useStore';
import './styles.css';
import './theme.css';
import './shell.css';
import './polish.css';

// Dev-only handle so UI states can be driven from the DevTools protocol while
// verifying animations (no effect on packaged builds).
if (import.meta.env.DEV) {
  (window as unknown as { __loomStore?: typeof useStore }).__loomStore = useStore;
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
