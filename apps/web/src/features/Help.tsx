import { Card, Page } from '../ui/kit';
import { helpText as M } from '../messages/screens/help';

const SECTIONS = [
  ['basic', M.basicTitle],
  ['assist', M.assistTitle],
  ['trouble', M.troubleTitle],
  ['consult', M.consultTitle],
  ['emergency', M.emergencyTitle],
  ['faq', M.faqTitle],
] as const;

function Steps({ items }: { items: readonly string[] }) {
  return (
    <ol className="list-decimal space-y-1 pl-5">
      {items.map((s) => (
        <li key={s}>{s}</li>
      ))}
    </ol>
  );
}

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="space-y-2">
      <h2 id={id} className="scroll-mt-20 text-lg font-bold">
        {title}
      </h2>
      {children}
    </Card>
  );
}

/** 使い方とよくある質問（P10-02） */
export function Help() {
  return (
    <Page title={M.title}>
      <nav aria-label={M.toc}>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {SECTIONS.map(([id, title]) => (
            <li key={id}>
              <a
                href={`#${id}`}
                className="underline"
                onClick={(e) => {
                  // HashRouter と衝突しないよう、見出しへはスクロールで移る
                  e.preventDefault();
                  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
                }}
              >
                {title}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <Section id="basic" title={M.basicTitle}>
        <Steps items={M.basic} />
      </Section>
      <Section id="assist" title={M.assistTitle}>
        <p>{M.assistLead}</p>
        <Steps items={M.assist} />
      </Section>
      <Section id="trouble" title={M.troubleTitle}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left">
                {M.troubleHead.map((h) => (
                  <th
                    key={h}
                    scope="col"
                    className="border-b border-black/15 py-1 pr-2 dark:border-white/20"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {M.trouble.map(([when, why, what]) => (
                <tr key={when} className="align-top">
                  <th scope="row" className="py-1 pr-2 text-left font-bold">
                    {when}
                  </th>
                  <td className="py-1 pr-2">{why}</td>
                  <td className="py-1">{what}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-sm">{M.troubleNote}</p>
      </Section>
      <Section id="consult" title={M.consultTitle}>
        <Steps items={M.consult} />
      </Section>
      <Section id="emergency" title={M.emergencyTitle}>
        <p>{M.emergencyLead}</p>
        <Steps items={M.emergency} />
        <p className="text-sm font-bold">{M.emergencyNote}</p>
      </Section>
      <Section id="keyboard" title={M.keyboardTitle}>
        <p className="text-sm">{M.keyboard}</p>
      </Section>
      <h2 id="faq" className="scroll-mt-20 text-lg font-bold">
        {M.faqTitle}
      </h2>
      {M.faq.map(([q, a]) => (
        <Card key={q}>
          <details>
            <summary className="cursor-pointer font-bold">{q}</summary>
            <p className="mt-2">{a}</p>
          </details>
        </Card>
      ))}
    </Page>
  );
}

/** 初回案内（ホーム）：閉じるまで出す */
export function FirstSteps({ onClose, onMore }: { onClose: () => void; onMore: () => void }) {
  return (
    <Card className="space-y-2 border-2 border-brand/40">
      <h2 className="text-lg font-bold">{M.firstTitle}</h2>
      <Steps items={M.first} />
      <div className="flex flex-wrap gap-3 pt-1">
        <button type="button" className="font-bold underline" onClick={onMore}>
          {M.firstMore}
        </button>
        <button type="button" className="underline" onClick={onClose}>
          {M.firstClose}
        </button>
      </div>
    </Card>
  );
}
