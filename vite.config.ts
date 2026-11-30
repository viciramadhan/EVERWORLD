import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const envAllowedHosts = (process.env.VITE_ALLOWED_HOSTS ?? '')
  .split(',')
  .map((host) => host.trim())
  .filter(Boolean);

const ALLOWED_HOSTS: string[] = [
  'localhost',
  '127.0.0.1',
  '10.0.2.2',
  'everworld.local',
  '.run.app',
  '.aistudio.google.com',
  '.usercontent.goog',
  '.googleusercontent.com',
  '.web.app',
  '.firebaseapp.com',
  ...envAllowedHosts,
];

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: ALLOWED_HOSTS,
  },
  preview: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: ALLOWED_HOSTS,
  },
});
