import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import type { KeyState, Service } from '@beamodel/shared';
import { api } from '../api.ts';
import { attempt, loadSettings, saveSettings, setDraft, toast, useStore } from '../store.ts';
import { Button, Confirm, Field, ModelCard, Sheet } from '../kit.tsx';

const KEYS: { id: Service; name: string; use: string; url: string; where: string }[] = [
  { id: 'google', name: 'Google', use: 'Fotos, vídeo, edición con palabras y lectura de estilos.', url: 'https://aistudio.google.com/apikey', where: 'Crear una clave en Google AI Studio' },
  { id: 'openai', name: 'OpenAI', use: 'Fotos y edición con palabras.', url: 'https://platform.openai.com/api-keys', where: 'Crear una clave en OpenAI' },
  { id: 'instagram', name: 'Instagram', use: 'Leer el estilo de perfiles profesionales. Opcional.', url: 'https://developers.facebook.com/tools/explorer/', where: 'Obtener el token en Meta for Developers' },
];
const SAY: Record<KeyState, (n: string) => [string, 'ok' | 'mal']> = {
  ok: (n) => [`${n} acepta la clave`, 'ok'], rechazada: (n) => [`${n} ya no acepta esta clave. Cámbiala.`, 'mal'],
  sin_permiso: (n) => [`La clave está guardada, pero ${n} no le deja consultar la cuenta. Si falla al usarla, revisa sus permisos.`, 'mal'], sin_comprobar: (n) => [`${n} no contesta ahora. La clave está guardada, sin comprobar.`, 'mal'],
};
export function Models({ admin, onAllow }: { admin: boolean; onAllow: () => void }) {
  const p = useStore((s) => s.providers), ext = useStore((s) => s.settings.privacy.externalAllowed), [edit, setEdit] = useState<Service | null>(null), [busy, setBusy] = useState<Service | null>(null), [ask, setAsk] = useState<{ title: string; text: string; action: string; run: () => void } | null>(null);
  const check = async (k: (typeof KEYS)[number]) => { setBusy(k.id); await attempt(async () => { const { state } = await api<{ state: KeyState }>(`/keys/${k.id}/check`, { method: 'POST' }); toast(...SAY[state](k.name)); await loadSettings(); }); setBusy(null); };
  const remove = (k: (typeof KEYS)[number]) => setAsk({ title: `¿Quitar la clave de ${k.name}?`, text: 'Se borra del servidor. Para volver a usarla tendrás que pegarla otra vez.', action: 'Quitar clave', run: () => void attempt(async () => { await api('/keys/' + k.id, { method: 'DELETE' }); await loadSettings(); }, 'Clave quitada') });
  return <section><h2>Claves</h2>
    <div className="keys">{KEYS.map((k) => <div key={k.id} data-ok={p[k.id]}><div><b>{k.name}</b><small>{k.use}</small></div><span>{p[k.id] ? 'Clave puesta' : 'Sin clave'}</span>{admin && <div className="row">{p[k.id] && <Button small busy={busy === k.id} aria-label={`Comprobar la clave de ${k.name}`} onClick={() => void check(k)}>Comprobar</Button>}<Button small kind={p[k.id] ? 'soft' : 'main'} aria-label={`${p[k.id] ? 'Cambiar' : 'Poner'} la clave de ${k.name}`} onClick={() => setEdit(k.id)}>{p[k.id] ? 'Cambiar' : 'Poner clave'}</Button>{p[k.id] && <Button small kind="bare" aria-label={`Quitar la clave de ${k.name}`} onClick={() => remove(k)}>Quitar</Button>}</div>}</div>)}</div>
    <p className="hint">{admin ? 'Se guardan en tu servidor y no se vuelven a mostrar. Cada servicio te cobra lo que uses con tu clave.' : 'Las claves las pone quien administra el servidor.'}</p>
    {(p.google || p.openai) && !ext && <div className="notice"><p>Ya hay clave, pero el envío de fotos a servicios externos está desactivado.</p><Button small onClick={onAllow}>Permitir</Button></div>}
    <Picker kind="image" title="Modelo para fotos" /><Picker kind="video" title="Modelo para vídeo" /><Picker kind="text" title="Modelo para textos y estilos" />
    <Sheet open={!!edit} onClose={() => setEdit(null)} title={`Clave de ${KEYS.find((k) => k.id === edit)?.name ?? ''}`}>{edit && <KeyForm key={edit} k={KEYS.find((x) => x.id === edit)!} onClose={() => setEdit(null)} />}</Sheet><Confirm ask={ask} onClose={() => setAsk(null)} /></section>;
}
function KeyForm({ k, onClose }: { k: (typeof KEYS)[number]; onClose: () => void }) {
  const [v, set] = useState({ value: '', account: '', password: '' }), [busy, setBusy] = useState(false), insta = k.id === 'instagram';
  const save = async () => { setBusy(true); await attempt(async () => { const { state } = await api<{ state: KeyState }>('/keys/' + k.id, { method: 'PUT', body: v }); await loadSettings(); onClose(); if (state === 'ok') toast('Clave comprobada y guardada'); else toast(...SAY[state](k.name)); }); setBusy(false); };
  // La casilla de la clave no es de tipo «password» para que el navegador no la guarde como si fuera una contraseña
  return <form onSubmit={(e) => { e.preventDefault(); void save(); }}><p className="hint"><a className="link" href={k.url} target="_blank" rel="noopener noreferrer">{k.where} <ExternalLink size={14} aria-hidden /></a></p>
    <Field label={insta ? 'Token' : 'Clave'} className="secret" value={v.value} autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={1000} placeholder="Pégala aquí" onChange={(e) => set({ ...v, value: e.target.value })} />
    {insta && <Field label="Identificador de la cuenta" inputMode="numeric" autoComplete="off" value={v.account} maxLength={30} hint="El número de tu cuenta profesional, no el nombre." onChange={(e) => set({ ...v, account: e.target.value })} />}
    <Field label="Tu contraseña de BeAModel" type="password" autoComplete="current-password" value={v.password} hint="Para que nadie cambie la clave con tu sesión abierta." onChange={(e) => set({ ...v, password: e.target.value })} />
    <div className="row end"><Button onClick={onClose}>Volver</Button><Button kind="main" type="submit" busy={busy} disabled={!v.value.trim() || !v.password || (insta && !v.account.trim())}>Guardar clave</Button></div></form>;
}
const FIELD = { image: 'imageModel', video: 'videoModel', text: 'textModel' } as const;
function Picker({ kind, title }: { kind: keyof typeof FIELD; title: string }) {
  const p = useStore((s) => s.providers), v = useStore((s) => s.settings.engine[FIELD[kind]]), list = p.models.filter((m) => m.kind === kind), on = list.some((m) => m.id === v && m.ready) ? v : '', auto = list.find((m) => m.id === p.auto[kind]);
  // Al cambiar el modelo general se suelta el que se hubiera elegido en Sesión: manda lo último que tocas
  const pick = (i: string) => { saveSettings((x) => { x.engine[FIELD[kind]] = i; }); if (kind === 'image') setDraft((d) => { d.engine.model = ''; }); };
  return <><h2 id={'m-' + kind}>{title}</h2><div className="models" role="radiogroup" aria-labelledby={'m-' + kind}>{list.length > 1 && <button type="button" role="radio" aria-checked={!on} onClick={() => pick('')}><b>Automático</b><small>{auto ? `Ahora usa ${auto.name}.` : 'Usará el primero que tenga clave.'}</small></button>}{list.map((m) => <ModelCard key={m.id} m={m} on={on === m.id || (list.length === 1 && m.ready)} onPick={() => pick(m.id)} />)}</div></>;
}
