import { Component, lazy, Suspense, type ComponentType, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useUi } from "@core/stores/ui";
import { continueDraft, newMessage, openRow } from "../state/actions";
import { useMobile, type Tab } from "../state/mobile";
import { Empty, TextButton } from "../ui/basics";

/** What a plugged screen gets; each uses the ones it needs. */
export interface ScreenProps {
  onOpenThread: (threadId: number) => void;
  /** Without an id: a new message. With one: that draft, reopened. */
  onCompose: (draftId?: number) => void;
  onBack: () => void;
  onDone: () => void;
}

const toMail = () => useMobile.getState().setTab("mail");
const navigation: ScreenProps = {
  onOpenThread: (id) => {
    toMail();
    useUi.getState().clearSelection();
    void openRow(id);
  },
  onCompose: (draftId) => {
    toMail();
    if (draftId == null) newMessage();
    else void continueDraft(draftId);
  },
  onBack: toMail,
  onDone: toMail,
};

/**
 * Where the other screens plug in. A folder src/screens/<tab>/index.tsx that
 * exports <Tab>Screen shows up under that tab.
 */
const found = import.meta.glob<Record<string, ComponentType<ScreenProps>>>("./*/index.tsx");

const screens = Object.fromEntries(
  Object.entries(found).map(([path, load]) => {
    const tab = path.split("/")[1];
    const name = `${tab[0].toUpperCase()}${tab.slice(1)}Screen`;
    return [tab, lazy(async () => ({ default: (await load())[name] }))];
  }),
);

export function Plugged({ tab }: { tab: Exclude<Tab, "mail"> }) {
  const { t } = useTranslation("mobile");
  const Screen = screens[tab];
  return (
    <Boundary
      key={tab}
      fallback={(retry) => (
        <Empty title={t("broken.title", { name: t(`nav.${tab}`) })} body={t("broken.body")}>
          <TextButton onClick={retry}>{t("retry")}</TextButton>
          <TextButton onClick={toMail}>{t("back")}</TextButton>
        </Empty>
      )}
    >
      <Suspense>
        <Screen {...navigation} />
      </Suspense>
    </Boundary>
  );
}

/** One broken screen must not take the mail down with it. */
class Boundary extends Component<{ fallback: (retry: () => void) => ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback(() => this.setState({ failed: false })) : this.props.children;
  }
}
