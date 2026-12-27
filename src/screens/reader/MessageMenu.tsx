import { useTranslation } from "react-i18next";
import { Copy, Languages, Mail, Phone, Printer, Reply, ReplyAll, Forward, Share, UserSearch } from "lucide-react";
import i18n from "@core/i18n";
import type { Address, MessageDetail } from "@core/ipc/types";
import { addressName, longTime } from "@core/lib/format";
import { messagePlainText, toggleMessageTranslation } from "@core/lib/translate";
import { useContactCard, useSettings } from "@core/queries/hooks";
import { useUi } from "@core/stores/ui";
import { copyAndSay, openLink, print } from "../../native";
import { answer, searchFor, shareMessage, type ThreadAction } from "../../state/actions";
import { closeSheet, openPanel } from "../../state/mobile";
import { Avatar } from "../../ui/basics";
import { ActionRows, SheetRow } from "../../ui/Sheet";

/** One message: who it went to, and what can be done to just this one. */
export const openMessage = (m: MessageDetail) =>
  openPanel("message", longTime(m.date), <MessageBody message={m} />, "reader");

export const openPerson = (person: Address) =>
  openPanel("person", addressName(person), <Person person={person} />, "reader");

function MessageBody({ message: m }: { message: MessageDetail }) {
  const { t } = useTranslation();
  const { data: settings } = useSettings();
  const tr = (key: string) => t(`mobile:${key}`);
  const text = () => messagePlainText(m);
  const groups: ThreadAction[][] = [
    [
      { id: "reply", icon: Reply, label: tr("reply"), run: () => answer(m, "reply") },
      { id: "replyAll", icon: ReplyAll, label: tr("replyAll"), run: () => answer(m, "reply_all") },
      { id: "forward", icon: Forward, label: tr("forward"), run: () => answer(m, "forward") },
    ],
    [
      { id: "translate", icon: Languages, label: tr("translate"), run: () => toggleMessageTranslation(m, settings) },
      { id: "copy", icon: Copy, label: tr("copyMessage"), run: () => void copyAndSay(text(), t("thread:attachment.preview.copied")) },
      { id: "print", icon: Printer, label: tr("printMessage"), run: () => void print(m.threadId, m.id) },
      { id: "share", icon: Share, label: tr("share"), run: () => void shareMessage(m) },
    ],
  ];
  const rows = ([["from", [m.from]], ["to_", m.to], ["cc", m.cc]] as const).filter(([, list]) => list.length > 0);
  return (
    <>
      {rows.map(([key, list]) => (
        <div key={key} role="group" aria-label={tr(key)} className="pb-2">
          <h3 className="text-sm text-muted">{tr(key)}</h3>
          {list.map((person) => (
            <SheetRow key={person.email} icon={<Avatar person={person} size={32} />} label={addressName(person)} note={person.name ? person.email : undefined} onClick={() => openPerson(person)} />
          ))}
        </div>
      ))}
      {m.via && <p className="pb-2 text-sm text-muted">{t("thread:details.via")} {m.via}</p>}
      <div className="border-t border-line-soft pt-2"><ActionRows groups={groups} /></div>
    </>
  );
}

function Person({ person }: { person: Address }) {
  const { t } = useTranslation();
  const { data: card } = useContactCard(person.email);
  const leave = (run: () => void) => () => {
    closeSheet();
    run();
  };
  const icon = (Icon: typeof Mail) => <Icon size={22} strokeWidth={1.75} />;
  return (
    <>
      <div className="flex items-center gap-4 pb-4">
        <Avatar person={person} size={56} />
        <div className="min-w-0 break-words select-text">
          <p>{person.email}</p>
          {card && <p className="text-sm text-muted">{[card.title, card.org].filter(Boolean).join(", ")}</p>}
        </div>
      </div>
      <SheetRow icon={icon(Mail)} label={t("mobile:writeTo")} onClick={leave(() => useUi.getState().openComposer({ mode: "new", initial: { to: [person], cc: [], subject: "", body: "" } }))} />
      <SheetRow icon={icon(UserSearch)} label={t("mobile:allFrom", { name: addressName(person) })} onClick={leave(() => searchFor(`from:${person.email} `))} />
      <SheetRow icon={icon(Copy)} label={t("thread:details.copyAddress")} onClick={leave(() => void copyAndSay(person.email, i18n.t("thread:details.copied", { value: person.email })))} />
      {card?.phones.map((phone) => {
        const number = phone.number;
        return <SheetRow key={number} icon={icon(Phone)} label={number} onClick={leave(() => openLink(`tel:${number.replace(/[^\d+]/g, "")}`))} />;
      })}
    </>
  );
}
