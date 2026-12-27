import { useEffect, useState } from 'react';
import { ExternalLink, Plus, Trash2 } from 'lucide-react';
import { EXTRA_PROVIDERS, KINDS, PROVIDERS, PROVIDER_NAME, bestOf, type KeyState, type Kind, type Provider, type Service } from '@beamodel/shared';
import { api } from '../api.ts';
import { attempt, loadSettings, modelFor, saveSettings, setDraft, toast, useStore } from '../store.ts';
import { Button, Choice, Confirm, Field, IconButton, Select, Sheet } from '../kit.tsx';

const KEYS: { id: Service; name: string; use: string; url: string; where: string }[] = [
  { id: 'google', name: 'Google', use: 'Fotos, vídeo, edición con palabras y lectura de estilos.', url: 'https://aistudio.google.com/apikey', where: 'Crear una clave en Google AI Studio' },
  { id: 'openai', name: 'OpenAI', use: 'Fotos y edición con palabras.', url: 'https://platform.openai.com/api-keys', where: 'Crear una clave en OpenAI' },
  { id: 'xai', name: 'Grok', use: 'Fotos, vídeo, edición con palabras y lectura de estilos.', url: 'https://console.x.ai/', where: 'Crear una clave en la consola de xAI' },
  { id: 'bfl', name: 'FLUX', use: 'Fotos y edición con palabras.', url: 'https://dashboard.bfl.ai/', where: 'Crear una clave en Black Forest Labs' },
  { id: 'anthropic', name: 'Claude', use: 'Prompts a partir de fotos, textos y lectura de estilos. No hace fotos.', url: 'https://platform.claude.com/settings/keys', where: 'Crear una clave en Claude Platform' },
  { id: 'mistral', name: 'Mistral', use: 'Prompts a partir de fotos, textos y lectura de estilos. No hace fotos.', url: 'https://console.mistral.ai/api-keys', where: 'Crear una clave en Mistral' },
  { id: 'instagram', name: 'Instagram', use: 'Leer el estilo de perfiles profesionales. Opcional.', url: 'https://developers.facebook.com/tools/explorer/', where: 'Obtener el token en Meta for Developers' },
];
const SAY: Record<KeyState, (n: string) => [string, 'ok' | 'mal']> = {
  ok: (n) => [`${n} acepta la clave`, 'ok'], rechazada: (n) => [`${n} ya no acepta esta clave. Cámbiala.`, 'mal'],
  sin_permiso: (n) => [`La clave está guardada, pero ${n} no le deja consultar la cuenta. Si falla al usarla, revisa sus permisos.`, 'mal'], sin_comprobar: (n) => [`${n} no contesta ahora. La clave está guardada, sin comprobar.`, 'mal'],
};
export function Models({ admin, onAllow }: { admin: boolean; onAllow: () => void }) {
  const p = useStore((s) => s.providers), ext = useStore((s) => s.settings.privacy.externalAllowed), [edit, setEdit] = useState<Service | null>(null), [more, setMore] = useState(false), [busy, setBusy] = useState<Service | null>(null), [ask, setAsk] = useState<{ title: string; text: string; action: string; run: () => void } | null>(null);
  const check = async (k: (typeof KEYS)[number]) => { setBusy(k.id); await attempt(async () => { const { state } = await api<{ state: KeyState }>(`/keys/${k.id}/check`, { method: 'POST' }); toast(...SAY[state](k.name)); await loadSettings(); }); setBusy(null); };
  const remove = (k: (typeof KEYS)[number]) => setAsk({ title: `¿Quitar la clave de ${k.name}?`, text: 'Se borra del servidor. Para volver a usarla tendrás que pegarla otra vez.', action: 'Quitar clave', run: () => void attempt(async () => { await api('/keys/' + k.id, { method: 'DELETE' }); await loadSettings(); }, 'Clave quitada') });
  const extra = (k: Service) => (EXTRA_PROVIDERS as readonly Service[]).includes(k), left = KEYS.filter((k) => extra(k.id) && !p[k.id]);
  const any = PROVIDERS.some((x) => p[x]);
  return <section><h2>Qué IA hace cada cosa</h2>
    {any && !ext && <div className="notice"><p>Ya hay clave, pero el envío de fotos a servicios externos está desactivado.</p><Button small onClick={onAllow}>Permitir</Button></div>}
    {any ? <div className="uses">{KINDS.map((k) => <Use key={k} kind={k} />)}</div> : <p className="hint">Pon la clave de una de estas IA para empezar. Con una basta.</p>}
    <h2>Tus IA</h2>
    <div className="ias">{KEYS.filter((k) => !extra(k.id) || p[k.id]).map((k) => <article key={k.id} className="ia" data-ok={p[k.id]}><header><div><h3>{k.name}</h3><small>{k.use}</small></div><span className="state">{p[k.id] ? 'Clave puesta' : 'Sin clave'}</span>{admin && <div className="row">{p[k.id] && <Button small busy={busy === k.id} aria-label={`Comprobar la clave de ${k.name}`} onClick={() => void check(k)}>Comprobar</Button>}<Button small kind={p[k.id] ? 'soft' : 'main'} aria-label={`${p[k.id] ? 'Cambiar' : 'Poner'} la clave de ${k.name}`} onClick={() => setEdit(k.id)}>{p[k.id] ? 'Cambiar' : 'Poner clave'}</Button>{p[k.id] && <Button small kind="bare" aria-label={`Quitar la clave de ${k.name}`} onClick={() => remove(k)}>Quitar</Button>}</div>}</header>
      {k.id !== 'instagram' && p[k.id] && <Picks p={k.id} admin={admin} />}</article>)}</div>
    {admin && left.length > 0 && <div className="row"><Button icon={<Plus size={17} />} onClick={() => setMore(true)}>Añadir otra IA</Button></div>}
    <p className="hint">{admin ? 'Las claves se guardan en tu servidor y no se vuelven a mostrar. Cada servicio te cobra lo que uses con la tuya.' : 'Las claves las pone quien administra el servidor.'}</p>
    <Sheet open={more} onClose={() => setMore(false)} title="Añadir otra IA"><p className="lead">Elige una y pega su clave. Aparecerá en la lista y podrás usarla en lo que sepa hacer.</p><ul className="list">{left.map((k) => <li key={k.id}><div><b>{k.name}</b><small>{k.use}</small></div><Button small aria-label={`Añadir ${k.name}`} onClick={() => { setMore(false); setEdit(k.id); }}>Añadir</Button></li>)}</ul></Sheet>
    <Sheet open={!!edit} onClose={() => setEdit(null)} title={`Clave de ${KEYS.find((k) => k.id === edit)?.name ?? ''}`}>{edit && <KeyForm key={edit} k={KEYS.find((x) => x.id === edit)!} onClose={() => setEdit(null)} />}</Sheet><Confirm ask={ask} onClose={() => setAsk(null)} /></section>;
}
const KIND: Record<Kind, [string, string]> = { image: ['Fotos y modelos', 'Modelo de fotos'], video: ['Vídeos', 'Modelo de vídeo'], text: ['Textos y estilos', 'Modelo de textos'] };
/** Al cambiar la IA general se suelta el modelo que se hubiera elegido en Sesión: manda lo último que tocas. */
const free = (k: Kind) => { if (k === 'image') setDraft((d) => { d.engine.model = ''; }); };
function Use({ kind }: { kind: Kind }) {
  const s = useStore(), all = s.providers.models.filter((m) => m.kind === kind), ready = (x: Provider) => all.some((m) => m.provider === x && m.ready), want = s.settings.engine.use[kind], cur = modelFor(s, kind);
  return <div><Choice<Provider | ''> label={KIND[kind][0]} value={want && ready(want) ? want : ''} options={[{ id: '', label: 'Automático' }, ...PROVIDERS.filter((x) => all.some((m) => m.provider === x)).map((x) => ({ id: x, label: PROVIDER_NAME[x], off: !ready(x) }))]} onChange={(v) => { saveSettings((x) => { x.engine.use[kind] = v; }); free(kind); }} /><small>{cur ? `Usa ${cur.name}` : 'Ninguna de tus claves sirve para esto'}</small></div>;
}
function Picks({ p, admin }: { p: Provider; admin: boolean }) {
  const s = useStore(), [open, setOpen] = useState(false), all = s.providers.models.filter((m) => m.provider === p), mine = all.filter((m) => m.custom);
  return <><div className="picks3">{KINDS.map((k) => { const l = all.filter((m) => m.kind === k), v = bestOf(all, s.settings.engine, k, p); return v && <div key={k}><Select label={KIND[k][1]} value={v.id} options={l.map((m) => ({ id: m.id, label: m.name }))} onChange={(i) => { saveSettings((x) => { x.engine.models[`${p}.${k}`] = i; }); free(k); }} /><small>{v.strengths}{v.listed === false && ' Tu clave no lo incluye en su lista: puede fallar.'}</small></div>; })}</div>
    {admin && <div className="row">{mine.map((m) => <span key={m.id} className="extra">{m.name}<IconButton label={`Quitar ${m.name}`} onClick={() => void attempt(async () => { await api('/models/' + p, { method: 'DELETE', body: { id: m.id } }); await loadSettings(); }, 'Modelo quitado')}><Trash2 size={14} /></IconButton></span>)}{p !== 'bfl' && <Button small icon={<Plus size={16} />} onClick={() => setOpen(true)}>Añadir modelo</Button>}</div>}
    <Sheet open={open} onClose={() => setOpen(false)} title={`Añadir un modelo de ${PROVIDER_NAME[p]}`}>{open && <AddModel p={p} />}</Sheet></>;
}
function AddModel({ p }: { p: Provider }) {
  const [l, setL] = useState<{ id: string; kind: Kind }[] | null>(null), load = async () => setL(await api('/models/' + p)); useEffect(() => { void attempt(load).then((x) => { if (x === undefined) setL((o) => o ?? []); }); }, []);
  if (!l) return <p><span className="spin" /> Pidiendo la lista a {PROVIDER_NAME[p]}</p>;
  return <><p className="lead">Modelos que tu clave ofrece y la app sabe usar. Cuando salga uno nuevo, aparecerá aquí.</p>{l.length ? <ul className="list">{l.map((m) => <li key={m.id}><div><b>{m.id}</b><small>{KIND[m.kind][0]}</small></div><Button small aria-label={`Añadir ${m.id}`} onClick={() => void attempt(async () => { await api('/models/' + p, { body: { id: m.id } }); await Promise.all([load(), loadSettings()]); }, 'Modelo añadido')}>Añadir</Button></li>)}</ul> : <p>Ahora mismo no hay ninguno más: ya los tienes todos.</p>}</>;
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
