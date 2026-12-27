import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowLeft, BellOff, CloudOff } from "lucide-react";
import type { SubscriptionSender } from "@core/ipc/types";
import { relativeTime } from "@core/lib/format";
import { unsubscribeMessageId } from "@core/lib/unsubscribe";
import { useSubscriptions } from "@core/queries/hooks";
import { useUi } from "@core/stores/ui";
import { Badge } from "@kit/badge/badge";
import { Skeleton } from "@kit/skeleton/skeleton";
import { searchFor } from "../../state/actions";
import { Avatar, cx, Empty, IconButton, TextButton } from "../../ui/basics";
import type { ScreenProps } from "../Plugged";

/** Everyone who sends in bulk: who writes the most, and who was let go. */
export function SubscriptionsScreen({ onBack }: ScreenProps) {
  const { t } = useTranslation();
  const query = useSubscriptions(useUi((s) => s.accountFilter));
  const [busy, setBusy] = useState<ReadonlySet<number>>(new Set());
  const all = query.data ?? [];
  const active = all.filter((x) => !x.unsubscribed);
  const gone = all.filter((x) => x.unsubscribed);
  const month = active.reduce<number>((n, x) => n + x.monthCount, 0);
  const stop = async (id: number) => {
    setBusy((b) => new Set(b).add(id));
    await unsubscribeMessageId(id);
    setBusy((b) => new Set([...b].filter((x) => x !== id)));
  };
  return (
    <>
      <header className="flex shrink-0 items-center gap-2 px-3" style={{ paddingTop: "calc(var(--safe-top) + 8px)", paddingRight: "calc(var(--safe-right) + var(--beside) + 12px)", paddingBottom: "calc(8px + var(--under))" }}>
        <IconButton icon={ArrowLeft} label={t("mobile:back")} onClick={onBack} />
        <h1 className="min-w-0 truncate font-display text-xl font-medium tracking-tight">{t("inbox:subscriptions.title")}</h1>
      </header>
      <div className="scroll min-h-0 flex-1 scroll-pb-(--bar) pb-[calc(2rem+var(--bar))]">
        {query.isError ? (
          <Empty title={t("mobile:loadFailed")} icon={<CloudOff size={26} strokeWidth={1.75} />}><TextButton onClick={() => void query.refetch()}>{t("mobile:retry")}</TextButton></Empty>
        ) : query.isPending ? (
          <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 pt-4">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} avatar lines={2} label={t("common:loading")} />)}</div>
        ) : all.length === 0 ? (
          <Empty title={t("inbox:subscriptions.empty")} icon={<BellOff size={26} strokeWidth={1.75} />} />
        ) : (
          <div className="mx-auto max-w-3xl px-4">
            {active.length > 0 && (
              <section>
                <p className="pb-1 text-sm text-muted">
                  {t("inbox:subscriptions.senders", { count: active.length })}, {t("inbox:subscriptions.emailsThisMonth", { count: month })}
                </p>
                <ul>
                  {active.map((x) => (
                    <Row key={`${x.accountId}:${x.address}`} sender={x} note={t("inbox:subscriptions.monthCount", { count: x.monthCount })}>
                      <TextButton disabled={busy.has(x.latestMessageId)} onClick={() => void stop(x.latestMessageId)}>{t("inbox:subscriptions.unsubscribe")}</TextButton>
                    </Row>
                  ))}
                </ul>
              </section>
            )}
            {gone.length > 0 && (
              <section className="pt-6">
                <h2 className="pb-1 text-sm font-medium text-muted">{t("inbox:subscriptions.unsubscribed")}</h2>
                <ul>
                  {gone.map((x) => (
                    <Row key={`${x.accountId}:${x.address}`} sender={x} note={relativeTime(x.unsubscribed!.at)} quiet>
                      {x.unsubscribed!.stillSending ? <Badge tone="danger">{t("inbox:subscriptions.stillSending")}</Badge>
                        : x.unsubscribed!.method === "browser" ? <span className="text-sm text-muted">{t("inbox:subscriptions.finishedInBrowser")}</span> : null}
                    </Row>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </div>
    </>
  );
}

function Row({ sender, note, quiet, children }: { sender: SubscriptionSender; note: string; quiet?: boolean; children: React.ReactNode }) {
  const name = sender.name || sender.address;
  return (
    <li className="flex items-center gap-2 border-b border-line-soft">
      <button type="button" onClick={() => searchFor(`from:${sender.address} `)} className="-ml-2 flex min-h-16 min-w-0 flex-1 items-center gap-3 rounded-2xl px-2 text-left active:bg-bg2 over:bg-bg2">
        <Avatar person={{ name, email: sender.address }} size={40} />
        <span className="min-w-0 flex-1">
          <span className={cx("block truncate", !quiet && "font-medium")}>{name}</span>
          <span className="block truncate text-sm text-muted">{sender.latestSubject}</span>
          <span className="block truncate text-sm text-muted tabular-nums">{note}</span>
        </span>
      </button>
      {children}
    </li>
  );
}
