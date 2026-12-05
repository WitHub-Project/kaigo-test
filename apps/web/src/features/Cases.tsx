import { useMemo, useState } from 'react';
import { useParams } from 'react-router';
import { Link } from 'react-router';
import { useApp } from '../app/state';
import { Card, Chip, Empty, Page } from '../ui/kit';
import { AdviceBody, categoryName } from './support/parts';
import { casesText as M } from '../messages/screens/cases';

/** ケース集（F-06）：場面・訴えからケース別アドバイスを引く */
export function Cases() {
  const { content } = useApp();
  const [q, setQ] = useState('');
  const [scene, setScene] = useState<string | null>(null);
  const c = content?.bundle;
  const list = useMemo(() => {
    if (!c) return [];
    const s = q.trim();
    return c.advices.filter(
      (a) =>
        (!scene || a.sceneIds.includes(scene)) &&
        (!s || a.title.includes(s) || a.situationExamples.some((x) => x.includes(s)) || a.points.some((x) => x.includes(s)) || a.categoryIds.some((id) => categoryName(c, id).includes(s))),
    );
  }, [c, q, scene]);
  if (!c) return null;
  const kinds = [
    { kind: 'patient', label: M.t01 /* ご本人の訴え・様子 */ },
    { kind: 'staff', label: M.t02 /* 介護場面 */ },
    { kind: 'basics', label: M.t03 /* 基本の関わり方 */ },
  ] as const;
  return (
    <Page title={M.t04 /* ケース集 */}>
      <label className="block">
        <span className="sr-only">{M.t05 /* ケースを探す */}</span>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={M.t06 /* ことばで探す（例：お風呂、夕方、財布） */}
          className="min-h-12 w-full rounded-xl border-2 border-black/15 bg-white px-3 dark:border-white/20 dark:bg-[#121816]"
        />
      </label>
      <div className="flex flex-wrap gap-2">
        {c.scenes.map((s) => (
          <Chip key={s.id} selected={scene === s.id} onClick={() => setScene(scene === s.id ? null : s.id)}>
            {s.name}
          </Chip>
        ))}
      </div>
      {list.length === 0 && <Empty>{M.t07 /* 見つかりませんでした */}</Empty>}
      {kinds.map(({ kind, label }) => {
        const items = list.filter((a) => a.kind === kind);
        if (!items.length) return null;
        return (
          <section key={kind} className="space-y-2">
            <h2 className="text-lg font-bold">{label}</h2>
            {items.map((a) => (
              <Card key={a.id}>
                <Link to={`/cases/${a.id}`} className="block text-lg font-bold text-brand underline-offset-4 hover:underline dark:text-[#9fd1bf]">
                  {a.title}
                </Link>
                <p className="text-xs text-ink/75 dark:text-white/75">{a.categoryIds.map((id) => categoryName(c, id)).join('・')}</p>
              </Card>
            ))}
          </section>
        );
      })}
    </Page>
  );
}

export function CaseDetail() {
  const { id } = useParams();
  const { content } = useApp();
  const a = content?.bundle.advices.find((x) => x.id === id);
  if (!content || !a) return <Page title={M.t08 /* ケース */}>{M.t07 /* 見つかりませんでした */}</Page>;
  return (
    <Page title={a.title}>
      <Card>
        {a.situationExamples.length > 0 && <p className="text-sm text-ink/70 dark:text-white/70">{M.t09 /* たとえば： */}{a.situationExamples.slice(0, 3).join('／')}</p>}
        <AdviceBody advice={a} content={content.bundle} />
        <p className="mt-3 text-xs text-ink/75 dark:text-white/75">{M.t10 /* 出典： */}{a.sources.join('、') || '—'}</p>
      </Card>
    </Page>
  );
}
