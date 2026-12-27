import { useState } from 'react';
import { useStore, boot } from '../store.ts';
import { api, ApiError } from '../api.ts';
import { Button, Field } from '../kit.tsx';
export function Auth() {
  const setup = useStore((s) => s.setup), [f, set] = useState({ username: '', password: '', code: '' }), [err, setErr] = useState(''), [busy, setBusy] = useState(false), up = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => set({ ...f, [k]: e.target.value });
  const send = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); setErr(''); try { await api(setup ? '/auth/setup' : '/auth/login', { body: setup ? f : { username: f.username, password: f.password } }); await boot(); } catch (x) { setErr(x instanceof ApiError ? x.message : 'No se pudo entrar.'); } finally { setBusy(false); } };
  return <div className="auth"><div className="auth-art" aria-hidden><i /><i /><i /></div><form onSubmit={send}><h1>BeAModel</h1><p>{setup ? 'Crea tu cuenta. El código aparece en el servidor al arrancarlo por primera vez.' : 'Entra para ver tus avatares y sesiones.'}</p>
    {setup && <Field label="Código del servidor" value={f.code} onChange={up('code')} required autoComplete="off" autoCapitalize="characters" spellCheck={false} />}<Field label="Usuario" value={f.username} onChange={up('username')} required autoComplete="username" autoCapitalize="none" spellCheck={false} /><Field label="Contraseña" type="password" value={f.password} onChange={up('password')} required autoComplete={setup ? 'new-password' : 'current-password'} {...(setup ? { hint: 'Al menos 10 caracteres. Varias palabras sueltas funcionan bien.' } : {})} />
    {err && <p className="form-err" role="alert">{err}</p>}<Button kind="main" type="submit" busy={busy}>{setup ? 'Crear cuenta' : 'Entrar'}</Button></form></div>;
}
