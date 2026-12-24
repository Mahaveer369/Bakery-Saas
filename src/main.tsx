import './index.css';
import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { App } from './App';

const root = document.getElementById('root')!;
const path = window.location.pathname.replace(/\/+$/, '') || '/';
const app = (
  <StrictMode>
    <App initialPath={path} builtAt={Number(root.dataset.now) || Date.now()} />
  </StrictMode>
);

// The build writes finished HTML for the home page and each category. Any other address, and
// local development, starts from an empty root.
if (root.dataset.route === path) {
  hydrateRoot(root, app);
} else {
  root.replaceChildren();
  createRoot(root).render(app);
}
