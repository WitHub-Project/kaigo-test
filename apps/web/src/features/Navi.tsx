import { Link, useParams } from 'react-router';
import { Card, Empty, NavTile, Page } from '../ui/kit';
import { naviText as M, type NaviItem } from '../messages/screens/navi';

const items: readonly NaviItem[] = M.items;

function tileSub(x: NaviItem): string {
  if (x.affiliate) return `${x.sub}${M.facility.tileSuffix}`;
  return x.body.length ? x.sub : `${x.sub}（${M.wip}）`;
}

/** 知って得する！お役立ちナビ（P14-06）：項目の一覧 */
export function Navi() {
  return (
    <Page title={M.title}>
      <p>{M.lead}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {items.map((x) => (
          <NavTile key={x.id} to={`/navi/${x.id}`} title={x.title} sub={tileSub(x)} icon={x.icon} />
        ))}
      </div>
    </Page>
  );
}

/**
 * 介護施設ナビ（P18-02）：老健施設の検索エンジンのアフィリエイトを貼る枠。
 * 外部の画像・スクリプトは CSP で止めているので、文字のリンクだけにする。患者の情報はリンクに付けない
 */
function FacilityNavi() {
  const F = M.facility;
  const links = F.links.filter((l) => l.url.startsWith('https://'));
  return (
    <section aria-label={F.region} className="space-y-3 rounded-xl border-2 border-black/15 p-4 dark:border-white/20">
      <p>
        <span className="mr-2 rounded bg-ink/80 px-2 py-0.5 text-xs font-bold text-white dark:bg-white/80 dark:text-ink">{F.pr}</span>
        {F.lead}
      </p>
      {links.length ? (
        <ul className="space-y-2">
          {links.map((l) => (
            <li key={l.url}>
              <a href={l.url} target="_blank" rel="sponsored noopener noreferrer" className="font-bold text-brand underline dark:text-[#9fd1bf]">
                {l.label}
                <span className="text-sm font-normal">{F.newTab}</span>
              </a>
              {l.note && <p className="text-sm">{l.note}</p>}
            </li>
          ))}
        </ul>
      ) : (
        <Empty>{F.empty}</Empty>
      )}
      <ul className="list-disc space-y-1 pl-5 text-sm text-ink/80 dark:text-white/80">
        {F.notes.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
    </section>
  );
}

/** 項目の記事。まだ記事がない項目は「工事中」と出す */
export function NaviArticle() {
  const { id } = useParams();
  const item = items.find((x) => x.id === id);
  if (!item) {
    return (
      <Page title={M.title}>
        <Empty>{M.notFound}</Empty>
      </Page>
    );
  }
  return (
    <Page title={item.title}>
      <Card className="space-y-3">
        <h2 className="text-xl font-bold">
          <span aria-hidden>{item.icon} </span>
          {item.title}
        </h2>
        {item.affiliate ? (
          <FacilityNavi />
        ) : item.body.length ? (
          item.body.map((p) => <p key={p}>{p}</p>)
        ) : (
          <div className="rounded-xl border-2 border-dashed border-amber-400 bg-amber-50 p-6 text-center dark:bg-amber-950/40">
            <p className="text-2xl font-bold">{M.wip}</p>
            <p className="mt-2">{M.wipBody}</p>
          </div>
        )}
      </Card>
      <p className="text-center">
        <Link to="/navi" className="underline">
          {M.backToList}
        </Link>
      </p>
    </Page>
  );
}
