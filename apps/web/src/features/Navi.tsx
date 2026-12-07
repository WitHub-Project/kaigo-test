import { Link, useParams } from 'react-router';
import { Card, Empty, NavTile, Page } from '../ui/kit';
import { naviText as M } from '../messages/screens/navi';

/** 知って得する！お役立ちナビ（P14-06）：項目の一覧 */
export function Navi() {
  return (
    <Page title={M.title}>
      <p>{M.lead}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {M.items.map((x) => (
          <NavTile key={x.id} to={`/navi/${x.id}`} title={x.title} sub={x.body.length ? x.sub : `${x.sub}（${M.wip}）`} icon={x.icon} />
        ))}
      </div>
    </Page>
  );
}

/** 項目の記事。まだ記事がない項目は「工事中」と出す */
export function NaviArticle() {
  const { id } = useParams();
  const item = M.items.find((x) => x.id === id);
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
        {item.body.length ? (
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
