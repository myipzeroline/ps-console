import { Suspense } from "react";
import { CheckinForm } from "@/components/admin/activities/checkin-form";
import { LevelsForm } from "@/components/admin/activities/levels-form";
import { MissionsForm } from "@/components/admin/activities/missions-form";
import { ShopForm } from "@/components/admin/activities/shop-form";
import { WheelForm } from "@/components/admin/activities/wheel-form";
import { Table, Td, Th } from "@/components/admin/ui";
import { Badge, Money, PageHeader, SectionTitle, Skeleton } from "@/components/ui/primitives";
import { formatDateTime } from "@/i18n/format";
import { getI18n, titled } from "@/i18n/rsc";
import { getAdminActivities } from "@/server/data/admin";

export const generateMetadata = () => titled((t) => t.admin.content.activities.title);

export default async function AdminActivitiesPage() {
  const ac = (await getI18n()).t.admin.content.activities;
  return (
    <>
      <PageHeader title={ac.title} description={ac.description} />
      <Suspense fallback={<Skeleton className="h-[640px] rounded-card" />}>
        <ActivitiesBody />
      </Suspense>
    </>
  );
}

async function ActivitiesBody() {
  const [data, { lang, t }] = await Promise.all([getAdminActivities(), getI18n()]);
  const ac = t.admin.content.activities;
  const rows = [
    { label: `${ac.wheel} · ${ac.today}`, s: data.stats.wheelToday },
    { label: `${ac.wheel} · ${ac.week}`, s: data.stats.wheelWeek },
  ];
  return (
    <div className="flex flex-col gap-8">
      {!data.ready && <p className="rounded-card border border-warning bg-warning-soft px-4 py-3 text-sm">{ac.notReady}</p>}
      <div className="flex flex-col gap-6">
        <WheelForm initial={data.settings.wheel} pointRule={data.pointRule} />
        {/* Their estimates compare against the wheel as it is saved. */}
        <CheckinForm initial={data.settings.checkin} wheel={data.settings.wheel} />
        <ShopForm initial={data.settings.shop} wheel={data.settings.wheel} pointRule={data.pointRule} />
        <MissionsForm initial={data.settings.missions} checkinOn={data.settings.checkin.enabled} wheelOn={data.settings.wheel.enabled} />
        <LevelsForm initial={data.settings.levels} />
      </div>

      <section aria-labelledby="act-stats">
        <SectionTitle id="act-stats">{ac.stats}</SectionTitle>
        <Table minWidth={560}>
          <thead>
            <tr>
              <Th>{ac.period}</Th>
              <Th align="right">{ac.plays}</Th>
              <Th align="right">{ac.pointsUsed}</Th>
              <Th align="right">{ac.paid}</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={r.label}>
                <Td>{r.label}</Td>
                <Td align="right" className="tnum">
                  {r.s.n.toLocaleString("en-US")}
                </Td>
                <Td align="right" className="tnum">
                  {r.s.cost.toLocaleString("en-US")}
                </Td>
                <Td align="right">
                  <Money satang={r.s.paid} decimals="auto" />
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </section>

      <section aria-labelledby="act-checkins">
        <SectionTitle id="act-checkins">{ac.checkin}</SectionTitle>
        {data.checkins === null ? (
          <p className="rounded-card border border-warning bg-warning-soft px-4 py-3 text-sm">{ac.notReady}</p>
        ) : (
          <Table minWidth={420}>
            <thead>
              <tr>
                <Th>{ac.period}</Th>
                <Th align="right">{ac.checkins}</Th>
                <Th align="right">{ac.pointsGiven}</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {[
                { label: ac.today, s: data.checkins.today },
                { label: ac.week, s: data.checkins.week },
              ].map((r) => (
                <tr key={r.label}>
                  <Td>{r.label}</Td>
                  <Td align="right" className="tnum">
                    {r.s.n.toLocaleString("en-US")}
                  </Td>
                  <Td align="right" className="tnum">
                    {r.s.points.toLocaleString("en-US")}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </section>

      <section aria-labelledby="act-shop">
        <SectionTitle id="act-shop">{ac.shop}</SectionTitle>
        {data.shop === null ? (
          <p className="rounded-card border border-warning bg-warning-soft px-4 py-3 text-sm">{ac.notReady}</p>
        ) : (
          <div className="flex flex-col gap-3">
            <Table minWidth={560}>
              <thead>
                <tr>
                  <Th>{ac.period}</Th>
                  <Th align="right">{ac.plays}</Th>
                  <Th align="right">{ac.pointsUsed}</Th>
                  <Th align="right">{ac.paid}</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {[
                  { label: ac.today, s: data.shop.today },
                  { label: ac.week, s: data.shop.week },
                ].map((r) => (
                  <tr key={r.label}>
                    <Td>{r.label}</Td>
                    <Td align="right" className="tnum">
                      {r.s.n.toLocaleString("en-US")}
                    </Td>
                    <Td align="right" className="tnum">
                      {r.s.points.toLocaleString("en-US")}
                    </Td>
                    <Td align="right">
                      <Money satang={r.s.paid} decimals="auto" />
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <h3 className="text-sm font-semibold">{ac.recentRedemptions}</h3>
            {data.shop.recent.length === 0 ? (
              <p className="rounded-card border border-line bg-surface px-4 py-6 text-center text-sm text-ink-3">{ac.noRedemptions}</p>
            ) : (
              <Table minWidth={560}>
                <tbody className="divide-y divide-line">
                  {data.shop.recent.map((r) => (
                    <tr key={r.id}>
                      <Td className="whitespace-nowrap text-ink-2">{formatDateTime(r.at, lang)}</Td>
                      <Td>
                        <a href={`/members/${r.userId}`} className="font-medium hover:text-brand">
                          {r.name || "-"}
                        </a>
                        {r.phone && <span className="ml-2 text-ink-3">{r.phone}</span>}
                      </Td>
                      <Td align="right" className="tnum">
                        {r.points.toLocaleString("en-US")} {ac.pointsUnit}
                      </Td>
                      <Td align="right">
                        <Money satang={r.credit} decimals="auto" />
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </div>
        )}
      </section>

      <section aria-labelledby="act-levels">
        <SectionTitle id="act-levels">{ac.recentLevelUps}</SectionTitle>
        {data.levelUps.length === 0 ? (
          <p className="rounded-card border border-line bg-surface px-4 py-6 text-center text-sm text-ink-3">{ac.noLevelUps}</p>
        ) : (
          <Table minWidth={560}>
            <tbody className="divide-y divide-line">
              {data.levelUps.map((u) => (
                <tr key={`${u.userId}-${u.level}`}>
                  <Td className="whitespace-nowrap text-ink-2">{formatDateTime(u.at, lang)}</Td>
                  <Td>
                    <a href={`/members/${u.userId}`} className="font-medium hover:text-brand">
                      {u.member || u.phone || "-"}
                    </a>
                    <span className="tnum block text-xs text-ink-3">{u.phone}</span>
                  </Td>
                  <Td>
                    <Badge tone="brand">{u.name}</Badge>
                  </Td>
                  <Td align="right">
                    <Money satang={u.bonus} decimals="auto" className="font-semibold" />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </section>

      <section aria-labelledby="act-wins">
        <SectionTitle id="act-wins">{ac.recentWins}</SectionTitle>
        {data.wins.length === 0 ? (
          <p className="rounded-card border border-line bg-surface px-4 py-6 text-center text-sm text-ink-3">{ac.noWins}</p>
        ) : (
          <Table minWidth={560}>
            <tbody className="divide-y divide-line">
              {data.wins.map((w) => (
                <tr key={`${w.kind}${w.id}`}>
                  <Td className="whitespace-nowrap text-ink-2">{formatDateTime(Number(w.at), lang)}</Td>
                  <Td>
                    <a href={`/members/${w.user_id}`} className="font-medium hover:text-brand">
                      {w.name}
                    </a>
                    <span className="tnum block text-xs text-ink-3">{w.phone}</span>
                  </Td>
                  <Td>
                    <Badge tone="brand">{ac.wheel}</Badge>
                  </Td>
                  <Td align="right">
                    <Money satang={w.amount} decimals="auto" className="font-semibold" />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </section>
    </div>
  );
}
