import { useSyncExternalStore } from 'react';
const get = () => location.hash.slice(1) || '/avatar';
export const usePath = () => useSyncExternalStore((f) => { addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, get);
export const go = (p: string) => { location.hash = p; };
export const parts = (p: string) => p.split('?')[0]!.split('/').filter(Boolean);
