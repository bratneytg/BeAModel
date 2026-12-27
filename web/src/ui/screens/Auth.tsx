import { useState } from 'react';
import { useStore, boot } from '../store.ts';
import { api, ApiError } from '../api.ts';
import { Button, Field } from '../kit.tsx';
export function Auth() {
  const setup = useStore((s) => s.setup), [f, set] = useState(() => { const code = /codigo=([A-F0-9]{10})/.exec(location.hash)?.[1] ?? ''; if (code) history.replaceState(null, '', '/'); return { username: '', password: '', code }; }), [err, setErr] = useState(''), [busy, setBusy] = useState(false), up = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => set({ ...f, [k]: e.target.value });
  const send = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); setErr(''); try { await api(setup ? '/auth/setup' : '/auth/login', { body: setup ? f : { username: f.username, password: f.password } }); await boot(); } catch (x) { setErr(x instanceof ApiError ? x.message : 'No se pudo entrar.'); } finally { setBusy(false); } };
  return <div className="auth"><div className="auth-art" aria-hidden><i /><i /><i /></div><form onSubmit={send}><h1>BeAModel</h1><p>{setup ? 'Elige un usuario y una contraseña para tu cuenta.' : 'Entra para ver tus avatares y sesiones.'}</p>
    {setup && !f.code.match(/^[A-F0-9]{10}$/) && <Field label="Código del servidor" hint="Aparece al arrancarlo por primera vez." value={f.code} onChange={up('code')} required autoComplete="off" autoCapitalize="characters" spellCheck={false} />}<Field label="Usuario" value={f.username} onChange={up('username')} required autoComplete="username" autoCapitalize="none" spellCheck={false} /><Field label="Contraseña" type="password" value={f.password} onChange={up('password')} required autoComplete={setup ? 'new-password' : 'current-password'} {...(setup ? { hint: 'Al menos 10 caracteres. Varias palabras sueltas funcionan bien.' } : {})} />
    {err && <p className="form-err" role="alert">{err}</p>}<Button kind="main" type="submit" busy={busy}>{setup ? 'Crear cuenta' : 'Entrar'}</Button></form></div>;
}
