import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import ConfigError from './components/ConfigError';
import GoogleCallback from './screens/GoogleCallback';
import { api } from './lib/api';
import './styles.css';
import './user-reset.css';
import './user.css';
import './forms.css';
import './shell.css';

createRoot(document.getElementById('root')).render(<React.StrictMode>{api ? (window.location.pathname === '/auth/callback' ? <GoogleCallback /> : <App />) : <ConfigError />}</React.StrictMode>);
