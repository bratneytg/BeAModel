import { EventEmitter } from 'node:events';
export type Change = { entity: 'job' | 'person' | 'photo' | 'shoot' | 'video' | 'inspiration' | 'preset' | 'prompt' | 'place' | 'settings' | 'look'; id: string; status?: string };
export const bus = new EventEmitter(); bus.setMaxListeners(500);
/** Avisa a todos los dispositivos del usuario (panel y móvil) de que algo cambió. */
export const changed = (user: string, c: Change) => { bus.emit('u:' + user, c); };
