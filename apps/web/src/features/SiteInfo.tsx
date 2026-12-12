import { Link } from 'react-router';
import { analyticsConfig } from '../lib/analytics/client';
import { Banner, Card, Page } from '../ui/kit';
import { siteInfoText as M, type InfoLink, type InfoPage, type InfoSection, type InfoTable } from '../messages/screens/siteInfo';

const pages: readonly InfoPage[] = M.pages;

/** ホームの「使い方とよくある質問」の下に出すリンク（P18-03。Issue #8 で番号の①〜④を外した：P19-01。外部送信について：P20-02） */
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

function InfoLinkItem({ link }: { link: InfoLink }) {
  if (link.href.startsWith('/')) {
    return (
      <Link to={link.href} className="underline">
        {link.label}
      </Link>
    );
  }
  // 外部のページ（Google の方針など）。押しても患者さんの情報は送らない
  return (
    <a href={link.href} target="_blank" rel="noopener noreferrer" className="underline">
      {link.label}
    </a>
  );
}

function InfoTableView({ table }: { table: InfoTable }) {
  return (
    // 横に流さず折り返す（スマートフォンの幅でも横のスクロールを作らない）
    <div>
      <table className="w-full table-fixed border-collapse text-left text-sm [overflow-wrap:anywhere]">
        <thead>
          <tr>
            {table.head.map((h, i) => (
              <th key={i} scope="col" className="border-b border-ink/20 px-2 py-1 font-bold dark:border-white/20">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, r) => (
            <tr key={r} className="align-top">
              {row.map((cell, c) =>
                c === 0 ? (
                  <th key={c} scope="row" className="border-b border-ink/10 px-2 py-1 font-bold dark:border-white/10">
                    {cell}
                  </th>
                ) : (
                  <td key={c} className="border-b border-ink/10 px-2 py-1 dark:border-white/10">
                    {cell}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SectionView({ s }: { s: InfoSection }) {
  const Heading = s.sub ? 'h3' : 'h2';
  return (
    <section className={`space-y-2 ${s.sub ? 'pl-3' : ''}`}>
      <Heading className={s.sub ? 'font-bold' : 'text-lg font-bold'}>{s.heading}</Heading>
      {s.paras?.map((t, i) => <p key={i}>{t}</p>)}
      {s.table && <InfoTableView table={s.table} />}
      {s.list && (
        <ul className="list-disc space-y-1 pl-5">
          {s.list.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ul>
      )}
      {s.after?.map((t, i) => <p key={i}>{t}</p>)}
      {s.links && (
        <ul className="space-y-1 pl-1">
          {s.links.map((l) => (
            <li key={l.href}>
              <InfoLinkItem link={l} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** このサイトについて・プライバシーポリシー・サイト利用規約・お問い合わせ（P18-03）・外部送信について（P20-02）。path で中身を選ぶ */
export function SiteInfo({ path }: { path: string }) {
  const page = pages.find((p) => p.path === path) ?? pages[0]!;
  return (
    <Page title={page.title}>
      <Banner tone="warn">{M.draftNote}</Banner>
      {page.analyticsStatus && <Banner tone="info">{analyticsConfig ? M.analyticsOn : M.analyticsOff}</Banner>}
      <Card className="space-y-5">
        {page.sections.map((s, i) => (
          <SectionView key={i} s={s} />
        ))}
        <p className="text-sm text-ink/75 dark:text-white/75">{page.updated}</p>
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
