import { Suspense, lazy, useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig, motion, type Variants } from 'motion/react';
import { Aperture, Clapperboard, Images, ListChecks, Palette, Settings2, UserRound, WifiOff, X } from 'lucide-react';
import { useStore, attempt, isAndroidApp, native } from './store.ts';
import { api } from './api.ts';
import { go, parts, usePath } from './router.ts';
import { Button, IconButton, Sheet, when } from './kit.tsx';
import { Auth } from './screens/Auth.tsx';
import { AvatarScreen } from './screens/Avatar.tsx';
import { Studio } from './screens/Studio.tsx';
import { Gallery, ShootScreen } from './screens/Gallery.tsx';
import { Styles } from './screens/Styles.tsx';
import { Videos } from './screens/Videos.tsx';
import { SettingsScreen } from './screens/Settings.tsx';
const Editor = lazy(() => import('./screens/Editor.tsx').then((m) => ({ default: m.Editor })));

const NAV = [{ id: 'avatar', label: 'Modelo', icon: UserRound }, { id: 'sesion', label: 'Sesión', icon: Aperture }, { id: 'fotos', label: 'Fotos', icon: Images }, { id: 'estilos', label: 'Estilos', icon: Palette }, { id: 'videos', label: 'Vídeos', icon: Clapperboard }] as const;
/** Cada diseño entra y sale a su manera. */
const MOVE: Record<string, Variants> = {
  ciclorama: { in: { opacity: 0, y: 26 }, on: { opacity: 1, y: 0, transition: { duration: 0.42, ease: [0.16, 1, 0.3, 1] } }, out: { opacity: 0, transition: { duration: 0.12 } } },
  minimalista: { in: { opacity: 0 }, on: { opacity: 1, transition: { duration: 0.22 } }, out: { opacity: 0, transition: { duration: 0.08 } } },
  noche: { in: { opacity: 0, y: -14, filter: 'blur(6px)' }, on: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.6, ease: [0.2, 0.7, 0.2, 1] } }, out: { opacity: 0, transition: { duration: 0.16 } } },
  camara: { in: { opacity: 1, clipPath: 'inset(50% 0 50% 0)' }, on: { opacity: 1, clipPath: 'inset(0% 0 0% 0)', transition: { duration: 0.2, ease: [0.3, 0, 0.2, 1] } }, out: { clipPath: 'inset(50% 0 50% 0)', transition: { duration: 0.1 } } },
  profesional: { in: { opacity: 0, x: 10 }, on: { opacity: 1, x: 0, transition: { duration: 0.18 } }, out: { opacity: 0, transition: { duration: 0.06 } } },
};
export function App() {
  const { ready, user, settings, toasts, offline, jobs } = useStore(), path = usePath(), [page = 'avatar', arg, sub] = parts(path), [tray, setTray] = useState(false), a = settings.appearance, reduce = a.motion === 'ninguna' ? 'always' : 'user', active = jobs.filter((j) => ['en_cola', 'en_marcha'].includes(j.status));
  useEffect(() => { const d = document.documentElement; d.dataset.theme = a.theme; d.dataset.motion = a.motion; d.dataset.density = a.density; d.dataset.app = String(isAndroidApp); const c = getComputedStyle(d).getPropertyValue('--bg').trim(); document.querySelector('meta[name=theme-color]')?.setAttribute('content', c); native({ type: 'theme', bg: c }); }, [a.theme, a.motion, a.density]);
  useEffect(() => { document.querySelector('main')?.scrollTo(0, 0); }, [page, arg]);
  const lock = settings.privacy.autoLockMinutes; useEffect(() => { if (!user || !lock) return; let t: ReturnType<typeof setTimeout>; const r = () => { clearTimeout(t); t = setTimeout(() => void api('/auth/logout', { method: 'POST' }).finally(() => location.reload()), lock * 60_000); }; r(); const ev = ['pointerdown', 'keydown', 'wheel'] as const; ev.forEach((e) => addEventListener(e, r, { passive: true })); return () => { clearTimeout(t); ev.forEach((e) => removeEventListener(e, r)); }; }, [user, lock]);
  if (!ready) return <div className="splash"><span className="spin" /></div>;
  const screen = page === 'editar' && arg ? <Editor id={arg} key={arg} /> : page === 'sesion' ? <Studio start={arg} /> : page === 'fotos' ? (arg ? <ShootScreen id={arg} /> : <Gallery />) : page === 'estilos' ? <Styles start={arg} /> : page === 'videos' ? <Videos /> : page === 'ajustes' ? <SettingsScreen start={arg} /> : <AvatarScreen id={arg} sub={sub} />;
  return <MotionConfig reducedMotion={reduce}>
    {!user ? <Auth /> : <div className={`shell page-${page}`}>
      <nav className="nav" aria-label="Secciones"><a className="brand" href="#/avatar" aria-label="BeAModel">BeAModel</a><div className="nav-items" style={{ '--n': Math.max(0, NAV.findIndex((n) => n.id === page || (n.id === 'fotos' && page === 'editar'))), '--off': page === 'ajustes' ? 1 : 0 } as never}>{NAV.map((n, i) => { const on = page === n.id || (n.id === 'fotos' && page === 'editar'); return <a key={n.id} href={`#/${n.id}`} style={{ '--i': i } as never} aria-current={on ? 'page' : undefined}>{on && <motion.i layoutId="nav" className="nav-mark" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}<n.icon size={21} strokeWidth={1.9} /><span>{n.label}</span></a>; })}</div>
        <div className="nav-end"><IconButton label={active.length ? `${active.length} trabajos en marcha` : 'Trabajos'} onClick={() => setTray(true)} className={active.length ? 'live' : ''}><ListChecks size={20} />{active.length > 0 && <em>{active.length}</em>}</IconButton><IconButton label="Ajustes" on={page === 'ajustes'} onClick={() => go('/ajustes')}><Settings2 size={20} /></IconButton></div></nav>
      <main><AnimatePresence mode="wait" initial={false}><motion.div key={page + (arg ?? '')} className="screen" variants={a.motion === 'suave' ? { in: { opacity: 0 }, on: { opacity: 1, transition: { duration: 0.2 } }, out: { opacity: 0, transition: { duration: 0.1 } } } : MOVE[a.theme]!} initial="in" animate="on" exit="out"><Suspense fallback={<div className="splash"><span className="spin" /></div>}>{screen}</Suspense></motion.div></AnimatePresence></main>
      <Tray open={tray} onClose={() => setTray(false)} />
    </div>}
    <div className="toasts" role="status" aria-live="polite"><AnimatePresence>{offline && <motion.p key="off" className="toast mal" initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }}><WifiOff size={16} /> Sin conexión con tu servidor. Reintentando.</motion.p>}{toasts.map((t) => <motion.p layout key={t.id} className={`toast ${t.kind}`} initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0, x: 40 }}>{t.text}</motion.p>)}</AnimatePresence></div>
  </MotionConfig>;
}
const ST: Record<string, string> = { en_cola: 'En cola', en_marcha: 'En marcha', listo: 'Listo', error: 'Falló', cancelado: 'Cancelado' };
function Tray({ open, onClose }: { open: boolean; onClose: () => void }) {
  const jobs = useStore((s) => s.jobs), live = jobs.filter((j) => ['en_cola', 'en_marcha'].includes(j.status)).reverse(), old = jobs.filter((j) => !['en_cola', 'en_marcha'].includes(j.status)).slice(0, 25);
  return <Sheet open={open} onClose={onClose} title="Trabajos"><p className="lead">Todo se procesa en tu servidor. Puedes cerrar la app: al volver estará hecho.</p>{live.length > 1 && <div className="row end"><Button small onClick={() => void attempt(() => api('/jobs/cancel-all', { method: 'POST' }))}>Cancelar todos</Button></div>}
    <ul className="jobs">{[...live, ...old].map((j) => <li key={j.id} data-s={j.status}><div><b>{j.title}</b><small>{j.error ?? ST[j.status]}{j.finished ? `, ${when(j.finished)}` : ''}</small>{j.status === 'en_marcha' && <i className="bar"><i style={{ transform: `scaleX(${Math.max(0.04, j.progress)})` }} /></i>}</div>{['en_cola', 'en_marcha'].includes(j.status) && <IconButton label={`Cancelar ${j.title}`} onClick={() => void attempt(() => api(`/jobs/${j.id}/cancel`, { method: 'POST' }))}><X size={16} /></IconButton>}</li>)}</ul>{!jobs.length && <p>No hay nada en marcha.</p>}</Sheet>;
}
