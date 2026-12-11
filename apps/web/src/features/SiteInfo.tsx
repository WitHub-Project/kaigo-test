import { Link } from 'react-router';
import { Banner, Card, Page } from '../ui/kit';
import { siteInfoText as M, type InfoPage } from '../messages/screens/siteInfo';

const pages: readonly InfoPage[] = M.pages;

/** ホームの「使い方とよくある質問」の下に出すリンク（P18-03。Issue #8 で番号の①〜④を外した：P19-01） */
export function SiteInfoLinks() {
  return (
    <nav aria-label={M.linksLabel}>
      <ul className="flex flex-wrap justify-center gap-x-4 gap-y-2 text-sm">
        {pages.map((p) => (
          <li key={p.path}>
            <Link to={p.path} className="underline">
              {p.title}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** このサイトについて・プライバシーポリシー・サイト利用規約・お問い合わせ（P18-03）。path で中身を選ぶ */
export function SiteInfo({ path }: { path: string }) {
  const page = pages.find((p) => p.path === path) ?? pages[0]!;
  return (
    <Page title={page.title}>
      <Banner tone="warn">{M.draftNote}</Banner>
      <Card className="space-y-5">
        {page.sections.map((s) => (
          <section key={s.heading} className="space-y-2">
            <h2 className="text-lg font-bold">{s.heading}</h2>
            {s.paras?.map((t) => <p key={t}>{t}</p>)}
            {s.list && (
              <ul className="list-disc space-y-1 pl-5">
                {s.list.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            )}
          </section>
        ))}
        <p className="text-sm text-ink/75 dark:text-white/75">{M.updated}</p>
      </Card>
      <SiteInfoLinks />
      <p className="text-center">
        <Link to="/" className="underline">
          {M.backHome}
        </Link>
      </p>
    </Page>
  );
}
