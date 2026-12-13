import { Suspense } from "react";
import { LobbyEditor, LobbyRow } from "@/components/admin/lobby-editor";
import { PageHeader, SectionTitle, Skeleton } from "@/components/ui/primitives";
import { GAME_CATEGORIES, homeHand } from "@/domain/lobby";
import { fmt } from "@/i18n/format";
import { getI18n, titled } from "@/i18n/rsc";
import { getAdminLobby } from "@/server/data/admin";

export const generateMetadata = () => titled((t) => t.admin.content.lobby.title);

/** The game covers of the member site's home page, grouped ยอดนิยม, มาใหม่ and แจ็คพอต; the ones it shows now are marked. */
export default async function AdminLobbyPage() {
  const lb = (await getI18n()).t.admin.content.lobby;
  return (
    <>
      <PageHeader title={lb.title} description={lb.description} />
      <Suspense fallback={<Skeleton className="h-96 rounded-card" />}>
        <LobbyBody />
      </Suspense>
    </>
  );
}

async function LobbyBody() {
  const [{ games, ready, cdn }, { t }] = await Promise.all([getAdminLobby(), getI18n()]);
  const lb = t.admin.content.lobby;
  const onHome = new Set(homeHand(games).map((g) => g.id));
  if (!ready) return <p className="rounded-card border border-warning bg-warning-soft px-4 py-3 text-sm">{lb.notReady}</p>;
  return (
    <div className="flex flex-col gap-8">
      <p className={`rounded-card border px-4 py-3 text-sm ${cdn ? "border-line bg-surface text-ink-2" : "border-warning bg-warning-soft"}`}>{cdn ? lb.cdnOn : lb.cdnOff}</p>
      {GAME_CATEGORIES.map((c) => {
        const list = games.filter((g) => g.category === c);
        return (
          <section key={c} aria-labelledby={`lobby-${c}`}>
            <SectionTitle id={`lobby-${c}`} action={<LobbyEditor game={null} category={c} />}>
              {fmt(lb.categoryTitle, { name: lb.categories[c], n: list.length })}
            </SectionTitle>
            {list.length === 0 ? (
              <p className="rounded-card border border-line bg-surface px-4 py-6 text-center text-sm text-ink-3">{lb.empty}</p>
            ) : (
              <ul className="grid grid-cols-1 gap-2 lg:grid-cols-2">
                {list.map((g, i) => (
                  <LobbyRow key={g.id} game={g} first={i === 0} last={i === list.length - 1} onHome={onHome.has(g.id)} />
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
