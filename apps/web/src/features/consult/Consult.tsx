import { useApp } from '../../app/state';
import { useLoad } from '../../lib/hooks';
import { store } from '../../app/services';
import { buildPatientContext } from '../../app/patient-context';
import { Page } from '../../ui/kit';
import { ConsultPanel } from './ConsultPanel';
import { consultText as M } from '../../messages/screens/consult';

/** F-14 こんな時どうする？（状況相談）。選択中の患者があれば「この方の場合」も使う */
export function Consult() {
  const { patientId, content, user } = useApp();
  const { data: ctx, loading } = useLoad(async () => {
    if (!patientId || !content) return null;
    const p = await store.patients.get(patientId);
    return p ? buildPatientContext(p, content.bundle, user?.displayName, Date.now()) : null;
  }, [patientId, content]);
  return (
    <Page title={M.t01 /* こんな時どうする？ */}>
      <p className="text-sm text-ink/70 dark:text-white/70">
        {M.t02 /* 困っている場面を、ことばで書いてください（例：「… */}</p>
      {!loading && <ConsultPanel ctx={ctx} />}
    </Page>
  );
}
