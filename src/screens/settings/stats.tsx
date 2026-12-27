import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { EmailStats } from "@core/ipc/types";
import { dateLocale } from "@core/lib/dateLocale";
import { useEmailStats } from "@core/queries/hooks";
import { Bars } from "./bars";
import { Col, Cols, css, Fact, Group, Segmented } from "./parts";

type Kind = "all" | "sent" | "received";

const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Weeks of the last year, oldest first, and the days they came from. */
function year(stats: EmailStats, kind: Kind) {
  const byDay = new Map(stats.days.map((d) => [d.date, d]));
  const days = Array.from({ length: 364 }, (_, i) => {
    const date = new Date();
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() - 363 + i);
    const d = byDay.get(dayKey(date));
    const sent = d?.sent ?? 0;
    const received = d?.received ?? 0;
    return { date, sent, received, value: kind === "sent" ? sent : kind === "received" ? received : sent + received };
  });
  const weeks = Array.from({ length: 52 }, (_, i) => days.slice(i * 7, i * 7 + 7));
  return { days, weeks };
}

export function StatsPage() {
  const { t } = useTranslation(["mobile", "settings"]);
  const { data } = useEmailStats();
  const [kind, setKind] = useState<Kind>("all");
  const [span, setSpan] = useState<"month" | "year">("month");
  const shown = useMemo(() => data && year(data, kind), [data, kind]);
  if (!data || !shown) return null;
  const n = (x: number) => x.toLocaleString(dateLocale());
  const day = (d: Date) => d.toLocaleDateString(dateLocale(), { day: "numeric", month: "short" });
  const total = shown.days.reduce((sum, d) => sum + d.value, 0);
  const busiest = shown.days.reduce((a, b) => (b.value > a.value ? b : a));
  const sum = (list: { sent: number; received: number }[]) => list.reduce((a, d) => ({ sent: a.sent + d.sent, received: a.received + d.received }), { sent: 0, received: 0 });
  const bars = (span === "month" ? shown.days.slice(-30).map((d) => [d]) : shown.weeks).map((list) => ({
    key: day(list[0].date),
    value: list.reduce((a, d) => a + d.value, 0),
    text: t("settings:stats.dayTitle", { date: list.length > 1 ? t("settings:ai.usage.weekOf", { date: day(list[0].date) }) : day(list[0].date), ...sum(list) }),
  }));
  const figures = (title: string, sent: number, received: number) => (
    <Fact label={title} value={t("mobile:set.stats.pair", { sent: n(sent), received: n(received) })} />
  );
  return (
    <Cols>
      <Col>
        <Group title={t("settings:stats.section")} note={t("settings:stats.intro")}>
          <Segmented<Kind> label={t("mobile:set.stats.show")} value={kind} options={(["all", "received", "sent"] as const).map((k) => [k, t(`settings:stats.${k}`)])} onChange={setKind} />
          <Segmented label={t("mobile:set.ai.period")} value={span} options={[["month", t("settings:ai.usage.range.30d")], ["year", t("settings:ai.usage.range.12m")]]} onChange={setSpan} />
          <div className={css.block}><Bars label={t(span === "month" ? "mobile:set.stats.daily" : "mobile:set.stats.weekly")} bars={bars} /></div>
        </Group>
      </Col>
      <Col>
        <Group title={t("mobile:set.stats.totals")}>
          {figures(t("settings:stats.today"), data.todaySent, data.todayReceived)}
          {figures(t("settings:stats.last7"), data.last7DaysSent, data.last7DaysReceived)}
          {figures(t("settings:stats.last30"), data.last30DaysSent, data.last30DaysReceived)}
          {figures(t("settings:stats.allTime"), data.totalSent, data.totalReceived)}
        </Group>
        <Group title={t("settings:ai.usage.recent")}>
          <Fact label={t(`settings:stats.${kind}`)} value={n(total)} />
          <Fact label={t("settings:ai.usage.dailyAverage")} value={(total / 364).toLocaleString(dateLocale(), { maximumFractionDigits: 1 })} />
          {busiest.value > 0 && <Fact label={t("settings:ai.usage.busiestDay")} value={`${day(busiest.date)}, ${n(busiest.value)}`} />}
        </Group>
      </Col>
    </Cols>
  );
}
