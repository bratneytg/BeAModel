/** Elegir la IA y, dentro de ella, el modelo. Se usa igual en Sesión, en el editor y en vídeos. */
import { PROVIDERS, PROVIDER_NAME, bestOf, type Kind, type Provider } from '@beamodel/shared';
import { modelFor, useStore } from './store.ts';
import { go } from './router.ts';
import { Button, Choice, Select } from './kit.tsx';

export function ModelPick({ kind, value, onChange }: { kind: Kind; value: string; onChange: (id: string) => void }) {
  const s = useStore(), all = s.providers.models.filter((m) => m.kind === kind), cur = modelFor(s, kind, value); if (!cur) return null;
  return <><Choice<Provider> label="IA" value={cur.provider} options={PROVIDERS.filter((p) => all.some((m) => m.provider === p)).map((p) => ({ id: p, label: PROVIDER_NAME[p], off: !all.some((m) => m.provider === p && m.ready) }))} onChange={(p) => onChange(bestOf(all, s.settings.engine, kind, p)?.id ?? '')} />
    <Select label="Modelo" value={cur.id} options={all.filter((m) => m.provider === cur.provider).map((m) => ({ id: m.id, label: m.name }))} onChange={onChange} /><p className="hint under">{cur.strengths}{cur.listed === false && ` Tu clave de ${PROVIDER_NAME[cur.provider]} no lo incluye en su lista: puede fallar.`}</p></>;
}
/** Aviso con el paso que falta para usar la IA. No enseña nada si está todo listo. */
export function AiGate({ kind }: { kind: Kind }) {
  const s = useStore(), key = s.providers.models.some((m) => m.kind === kind && m.ready); if (key && s.settings.privacy.externalAllowed) return null;
  return <div className="notice"><p>{key ? 'Falta permitir el envío de fotos a la IA.' : 'Falta la clave de una IA.'}</p><Button small onClick={() => go('/ajustes/ia')}>{key ? 'Permitir' : 'Poner clave'}</Button></div>;
}
