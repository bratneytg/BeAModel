/** Prompts guardados y prompts sacados de una foto. */
import { useEffect, useState } from 'react';
import { Aperture, Copy, Pencil, Sparkles, Trash2 } from 'lucide-react';
import { api, src, type Prompt } from './api.ts';
import { aiReady, applyPrompt, attempt, placeText, useStore } from './store.ts';
import { go } from './router.ts';
import { AiGate } from './ModelPick.tsx';
import { Area, Button, Confirm, Choice, Field, IconButton, Pic, Sheet } from './kit.tsx';

const start = (text: string) => { applyPrompt(text); go('/sesion'); };
const build = (text: string) => { placeText(text); go('/estilos/ambientaciones'); };
type PK = Prompt['kind'];
export function SavePrompt({ open, onClose, text }: { open: boolean; onClose: () => void; text: string }) {
  const [name, setName] = useState('');
  return <Sheet open={open} onClose={onClose} title="Guardar prompt"><Field label="Nombre" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /><div className="row end"><Button kind="main" disabled={!name.trim()} onClick={() => void attempt(async () => { await api('/prompts', { body: { name: name.trim(), text: text.trim() } }); setName(''); onClose(); }, 'Prompt guardado')}>Guardar prompt</Button></div></Sheet>;
}
export type Source = { id: string; assets: string[]; name?: string; kind?: PK; /** Viene de una ambientación, no de la inspiración. */ place?: boolean };
/** Instagram solo da una vista previa recortada de sus publicaciones. */
export const cropped = (name?: string) => /(^|\.)instagram\.com$/.test(name ?? '');
/** De una foto de la inspiración sale un prompt que se revisa, se usa o se guarda. */
export function PromptMaker({ from, onClose }: { from: Source | null; onClose: () => void }) { return <Sheet open={!!from} onClose={onClose} title="Prompt de una foto">{from && <Maker key={from.id} from={from} onClose={onClose} />}</Sheet>; }
function Maker({ from, onClose }: { from: Source; onClose: () => void }) {
  const ok = useStore((s) => aiReady(s, 'text')), [asset, setAsset] = useState(from.assets[0]!), [busy, setBusy] = useState(false), [name, setName] = useState(''), [text, setText] = useState(''), [kind, setKind] = useState<PK>(from.kind ?? 'foto');
  const make = async () => { setBusy(true); await attempt(async () => { const r = await api<{ name: string; prompt: string }>(from.place ? `/places/${from.id}/prompt` : `/inspirations/${from.id}/prompt`, from.place ? { method: 'POST' } : { body: { asset, kind } }); setName(r.name); setText(r.prompt); }); setBusy(false); }, ready = text.trim().length >= 3;
  return <><Pic key={asset} className="whole" src={src(asset, 800)} alt="Foto que se va a leer, entera" />{cropped(from.name) && <div className="notice"><p>Instagram solo da una vista previa recortada. Para un prompt fiel, sube la foto o compártela con la app.</p></div>}
    {from.assets.length > 1 && <div className="strip pickphoto" role="group" aria-label="Foto que se va a leer">{from.assets.map((a, i) => <button key={a} type="button" aria-pressed={a === asset} aria-label={`Foto ${i + 1}`} disabled={busy} onClick={() => setAsset(a)}><img src={src(a, 320)} alt="" /></button>)}</div>}
    {!from.place && <Choice label="Qué describir" value={kind} options={[{ id: 'foto', label: 'La foto entera' }, { id: 'ambiente', label: 'Solo la ambientación' }]} onChange={(k) => { setKind(k); setText(''); setName(''); }} />}
    <AiGate kind="text" /><p className="hint gap">{kind === 'ambiente' ? 'La IA describe solo el lugar: espacio, objetos, luz y ambiente. Si sale alguien, no lo tiene en cuenta.' : 'La IA describe el lugar, la pose, la ropa, la luz y el encuadre. No describe a quien sale.'}</p>
    <div className="row gap"><Button kind={ready ? 'soft' : 'main'} busy={busy} disabled={!ok} icon={<Sparkles size={17} />} onClick={() => void make()}>{ready ? 'Volver a crear' : 'Crear prompt'}</Button></div>
    {ready && <><Area label="Prompt" value={text} rows={8} maxLength={2000} onChange={(e) => setText(e.target.value)} /><Field label="Nombre" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /><div className="row end">{kind === 'ambiente' ? <Button icon={<Sparkles size={17} />} onClick={() => { build(text.trim()); onClose(); }}>Crear este lugar</Button> : <Button icon={<Aperture size={17} />} onClick={() => start(text.trim())}>Usar en una sesión</Button>}<Button kind="main" disabled={!name.trim()} onClick={() => void attempt(async () => { await api('/prompts', { body: { name: name.trim(), text: text.trim(), asset, kind } }); onClose(); }, 'Prompt guardado')}>Guardar prompt</Button></div></>}</>;
}
export function PromptList() {
  const prompts = useStore((s) => s.prompts), [edit, setEdit] = useState<Prompt | null>(null), [ask, setAsk] = useState<{ title: string; text: string; action: string; run: () => void } | null>(null);
  if (!prompts.length) return <p className="lead">Aquí se guardan tus prompts. Saca uno de una foto en Inspiración, o guarda el texto de una sesión.</p>;
  return <><div className="insp">{prompts.map((p) => <article key={p.id}>{p.asset && <div className="covers" data-n={1}><Pic src={src(p.asset, 800)} alt="" /></div>}<h3>{p.name}</h3>{p.kind === 'ambiente' && <p className="tag">Ambientación</p>}<p className="clamp more">{p.text}</p><div className="row"><Button small kind="main" icon={<Aperture size={15} />} onClick={() => (p.kind === 'ambiente' ? build(p.text) : start(p.text))}>{p.kind === 'ambiente' ? 'Crear lugar' : 'Usar'}</Button><IconButton label={`Copiar ${p.name}`} onClick={() => void attempt(() => navigator.clipboard.writeText(p.text), 'Copiado')}><Copy size={16} /></IconButton><IconButton label={`Cambiar ${p.name}`} onClick={() => setEdit(p)}><Pencil size={16} /></IconButton><IconButton label={`Borrar ${p.name}`} onClick={() => setAsk({ title: `¿Borrar «${p.name}»?`, text: 'Las sesiones hechas con él se quedan como están.', action: 'Borrar prompt', run: () => void attempt(() => api('/prompts/' + p.id, { method: 'DELETE' })) })}><Trash2 size={16} /></IconButton></div></article>)}</div>
    <Sheet open={!!edit} onClose={() => setEdit(null)} title="Cambiar prompt">{edit && <Edit key={edit.id} p={edit} onClose={() => setEdit(null)} />}</Sheet><Confirm ask={ask} onClose={() => setAsk(null)} /></>;
}
function Edit({ p, onClose }: { p: Prompt; onClose: () => void }) {
  const [name, setName] = useState(p.name), [text, setText] = useState(p.text); useEffect(() => { setName(p.name); setText(p.text); }, [p.id]);
  return <><Field label="Nombre" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /><Area label="Prompt" value={text} rows={9} maxLength={2000} onChange={(e) => setText(e.target.value)} /><div className="row end"><Button kind="main" disabled={!name.trim() || text.trim().length < 3} onClick={() => void attempt(async () => { await api('/prompts/' + p.id, { method: 'PUT', body: { name: name.trim(), text: text.trim() } }); onClose(); }, 'Prompt guardado')}>Guardar cambios</Button></div></>;
}
