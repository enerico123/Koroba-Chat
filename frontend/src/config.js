// Adresses du backend. Par défaut : même origine que la page (proxy Vite en dev, Caddy en production).
// Pour une app mobile (Capacitor) ou un frontend hébergé ailleurs, définir à la compilation :
//   VITE_API_BASE=https://koroba-chat.duckdns.org/api  VITE_SOCKET_URL=https://koroba-chat.duckdns.org
export const API_BASE = import.meta.env.VITE_API_BASE || '/api'
export const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || undefined
