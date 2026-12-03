import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.js';
import './style.css';
import './styles/layout.css';
import './styles/account.css';
import './styles/discovery.css';
import './styles/editor.css';
import './styles/admin.css';
import { ErrorBoundary } from './components/ErrorBoundary.js';

createRoot(document.getElementById('root')).render(
  createElement(ErrorBoundary, null, createElement(App)),
);
