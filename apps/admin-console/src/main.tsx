import React from 'react';
import { createRoot } from 'react-dom/client';
import '@gu/ui/styles.css';
import { AuthProvider, ToastProvider, readEnv } from '@gu/ui';
import { App } from './App';
createRoot(document.getElementById('root')!).render(<AuthProvider env={readEnv()}><ToastProvider><App /></ToastProvider></AuthProvider>);
