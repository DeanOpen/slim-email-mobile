import { useEffect, useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { ArrowLeft, ArrowRight, Check, Minus, Plus } from "lucide-react";
import { isPermissionGranted, requestPermission } from "@tauri-apps/plugin-notification";
import { Button } from "@kit/button/button";
import { SUPPORTED_LANGUAGES, setLanguage } from "@core/i18n";
import { Input } from "@kit/input/input";
import { call } from "@core/ipc/commands";
import { errorMessage } from "@core/ipc/errors";
import type { Settings } from "@core/ipc/types";
import { ACCENT_PRESETS } from "@core/lib/accent";
import { stepZoom, ZOOM_LEVELS, zoomPercent } from "@core/lib/zoom";
import { queryClient } from "@core/queries/client";
import { useAiStatus } from "@core/queries/hooks";
import { updateSettings } from "@core/queries/settings";
import { useUi } from "@core/stores/ui";
import { SWIPE_ACTIONS, useMobile, type SwipeAction } from "../../state/mobile";
import { PasswordField } from "../../kit/password-field/password-field";
import { useConnection } from "../onboarding/connection";
import { isDark } from "./apply";
import { IconButton } from "../../ui/basics";
import { css, Group, LinkRow, Note, PaneSheet, PickRow, Segmented, ToggleRow } from "./parts";

export const save = (patch: Partial<Settings>) => void updateSettings(patch);

type Flag = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings];

/** An on/off setting under its shared name. */
function Flip({ s, k, label, hint }: { s: Settings; k: Flag; label: string; hint?: string }) {
  return <ToggleRow label={label} hint={hint} on={s[k]} onChange={(on) => save({ [k]: on })} />;
}

function endonym(code: string) {
  const name = new Intl.DisplayNames([code], { type: "language" }).of(code) ?? code;
  return name.charAt(0).toLocaleUpperCase(code) + name.slice(1);
}

export function Appearance({ s }: { s: Settings }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const zoom = zoomPercent(s.zoomPercent);
  const dark = isDark(s.theme);
  return (
    <>
      <Group title={t("mobile:settings.appearance.look")} scope="shared">
        <Segmented<Settings["theme"]>
          label={t("settings:theme.mode")}
          value={s.theme}
          options={[["system", t("settings:theme.system")], ["snow", t("settings:theme.light")], ["carbon", t("settings:theme.dark")]]}
          onChange={(theme) => save({ theme })}
        />
        <div role="radiogroup" aria-label={t("settings:accent.label")} className={css.block}>
          <p className={css.blockLabel}>{t("settings:accent.label")}</p>
          <div className={css.swatches}>
            {ACCENT_PRESETS.map((a) => {
              const on = s.accentColor === a.key;
              return (
                <button
                  key={a.key}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={t(`settings:accent.colors.${a.key}`)}
                  title={t(`settings:accent.colors.${a.key}`)}
                  onClick={() => save({ accentColor: a.key })}
                  className={css.swatch}
                >
                  <span style={{ background: dark ? a.dark : a.light }}>
                    {on && <Check size={18} strokeWidth={2} aria-hidden />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        <Flip s={s} k="higherDarkContrast" label={t("settings:darkContrast.label")} hint={t("settings:darkContrast.hint")} />
      </Group>
      <Group title={t("mobile:settings.appearance.language")} scope="shared">
        <PickRow
          label={t("settings:language.label")}
          value={s.language}
          options={[["system", t("settings:language.system")], ...SUPPORTED_LANGUAGES.map((c): [string, string] => [c, endonym(c)])]}
          onChange={(language) => {
            save({ language });
            void setLanguage(language);
          }}
        />
        <PickRow
          label={t("mobile:settings.appearance.clock")}
          value={s.hourCycle}
          options={[["auto", t("mobile:settings.appearance.clockAuto")], ["h12", t("mobile:settings.appearance.clock12")], ["h23", t("mobile:settings.appearance.clock24")]]}
          onChange={(hourCycle) => save({ hourCycle })}
        />
        <PickRow
          label={t("settings:calendarWeekStart.label")}
          value={s.calendarWeekStart}
          options={[["monday", t("settings:calendarWeekStart.monday")], ["sunday", t("settings:calendarWeekStart.sunday")]]}
          onChange={(calendarWeekStart) => save({ calendarWeekStart })}
        />
      </Group>
      <Group title={t("mobile:settings.appearance.size")} scope="device" note={t("mobile:settings.appearance.sizeHint")}>
        <div className={css.stepper}>
          <IconButton icon={Minus} label={t("settings:zoom.smaller")} disabled={zoom === ZOOM_LEVELS[0]} onClick={() => save({ zoomPercent: stepZoom(zoom, -1) })} />
          <output>{zoom}%</output>
          <IconButton icon={Plus} label={t("settings:zoom.bigger")} disabled={zoom === ZOOM_LEVELS.at(-1)} onClick={() => save({ zoomPercent: stepZoom(zoom, 1) })} />
        </div>
        <div className={`${css.block} ${css.sample}`}>
          <p>{t("mobile:settings.appearance.sample")}</p>
          <p>{t("mobile:settings.appearance.sampleBody")}</p>
        </div>
      </Group>
      <Group title={t("mobile:settings.appearance.layout")} scope="device">
        <p className={`${css.info} ${css.hint}`}>{t("mobile:settings.appearance.layoutHint")}</p>
      </Group>
    </>
  );
}

const SWIPE_TINT: Record<SwipeAction, string> = {
  archive: "var(--success)", snooze: "var(--warning)", trash: "var(--danger)", toggleRead: "var(--info)", none: "var(--text-muted)",
};

export function InboxPage({ s }: { s: Settings }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const swipe = useMobile((m) => m.swipe);
  const setSwipe = useMobile((m) => m.setSwipe);
  const name = (a: SwipeAction) => t(`mobile:settings.inbox.${a}`);
  const actions = SWIPE_ACTIONS.map((a): [SwipeAction, string] => [a, name(a)]);
  return (
    <>
      <Group title={t("mobile:settings.inbox.swipes")} scope="device" note={t("mobile:settings.inbox.swipeHint")}>
        <div aria-hidden className={css.swipes}>
          <span style={{ "--tint": SWIPE_TINT[swipe.right] } as CSSProperties}><ArrowRight size={20} strokeWidth={1.75} />{name(swipe.right)}</span>
          <span style={{ "--tint": SWIPE_TINT[swipe.left] } as CSSProperties}>{name(swipe.left)}<ArrowLeft size={20} strokeWidth={1.75} /></span>
        </div>
        <PickRow label={t("mobile:settings.inbox.right")} value={swipe.right} options={actions} onChange={(a) => setSwipe("right", a)} />
        <PickRow label={t("mobile:settings.inbox.left")} value={swipe.left} options={actions} onChange={(a) => setSwipe("left", a)} />
      </Group>
      <Group title={t("mobile:settings.inbox.list")} scope="shared">
        <Segmented<Settings["tabCounts"]>
          label={t("settings:tabCounts.label")}
          value={s.tabCounts}
          options={[["unread", t("settings:tabCounts.unread")], ["all", t("settings:tabCounts.all")], ["off", t("settings:tabCounts.off")]]}
          onChange={(tabCounts) => save({ tabCounts })}
        />
        <Flip s={s} k="showMessagePreviews" label={t("settings:messagePreviews.label")} />
        <Flip s={s} k="showSenderPhotos" label={t("settings:showSenderPhotos.label")} hint={t("mobile:settings.inbox.photosHint")} />
        <Flip s={s} k="groupByDate" label={t("settings:groupByDate.label")} />
      </Group>
      <Group title={t("mobile:settings.inbox.reading")} scope="shared">
        <Flip s={s} k="autoAdvance" label={t("mobile:settings.inbox.advance")} hint={t("mobile:settings.inbox.advanceHint")} />
        <Flip s={s} k="archiveMarksRead" label={t("settings:archiveMarksRead.label")} />
        <Flip s={s} k="expandAllMessages" label={t("settings:expandAllMessages.label")} />
        <Flip s={s} k="loadRemoteImages" label={t("settings:loadRemoteImages.label")} hint={t("mobile:settings.inbox.imagesHint")} />
      </Group>
      <Group title={t("mobile:settings.inbox.sending")} scope="shared">
        <PickRow
          label={t("mobile:settings.inbox.undo")}
          value={s.undoSendSeconds}
          options={[...new Set([5, 10, 20, 30, s.undoSendSeconds])].sort((a, b) => a - b).map((n): [number, string] => [n, t("mobile:settings.inbox.seconds", { n })])}
          onChange={(undoSendSeconds) => save({ undoSendSeconds })}
        />
        <Flip s={s} k="leaveAfterReply" label={t("mobile:settings.inbox.leave")} hint={t("mobile:settings.inbox.leaveHint")} />
      </Group>
    </>
  );
}

export function Notifications({ s }: { s: Settings }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const server = useConnection((c) => c.mode === "server");
  const [allowed, setAllowed] = useState<"allowed" | "ask" | "blocked">("ask");
  useEffect(() => {
    isPermissionGranted().then((ok) => ok && setAllowed("allowed"), () => {});
  }, []);
  const lead = [0, 5, 10, 15, 30];
  if (!lead.includes(s.meetingNotifyLeadMinutes)) lead.push(s.meetingNotifyLeadMinutes);
  return (
    <>
      <Note>{t(server ? "mobile:settings.notifications.server" : "mobile:settings.notifications.direct")}</Note>
      <Group title={t("mobile:settings.notifications.new")} scope="shared">
        <Flip s={s} k="notificationsEnabled" label={t("mobile:settings.notifications.enabled")} hint={t("mobile:settings.notifications.enabledHint")} />
        {s.notificationsEnabled && (
          <>
            <PickRow
              label={t("settings:notificationScope.label")}
              value={s.notificationScope}
              options={[
                ["important", t("settings:notificationScope.important")],
                ["all", t("settings:notificationScope.all")],
                // Choosing the tabs themselves is a desktop screen so far: keep the choice, don't offer it.
                ...(s.notificationScope === "tabs" ? [["tabs", t("settings:notificationScope.tabs")] as [Settings["notificationScope"], string]] : []),
              ]}
              onChange={(notificationScope) => save({ notificationScope })}
            />
            <Flip s={s} k="notificationBodyExcerpt" label={t("settings:notificationExcerpt.label")} />
          </>
        )}
      </Group>
      <Group title={t("mobile:settings.notifications.sounds")} scope="shared">
        <Flip s={s} k="soundEnabled" label={t("settings:sound.label")} />
        <Flip s={s} k="sendSoundEnabled" label={t("settings:sendSound.label")} />
        <Flip s={s} k="copyVerificationCodes" label={t("settings:verificationCodes.label")} hint={t("mobile:settings.notifications.codesHint")} />
        <PickRow
          label={t("mobile:settings.notifications.meetings")}
          value={s.meetingNotifyLeadMinutes}
          options={lead.sort((a, b) => a - b).map((n): [number, string] => [n, n === 0 ? t("settings:meetingReminder.off") : t("settings:meetingReminder.minutes", { count: n })])}
          onChange={(meetingNotifyLeadMinutes) => save({ meetingNotifyLeadMinutes })}
        />
      </Group>
      <Group title={t("mobile:settings.notifications.permission")} scope="device" note={t("mobile:settings.notifications.permissionHint")}>
        {allowed === "ask" ? (
          <div className={css.block}>
            <Button
              variant="secondary"
              className={css.wide}
              onClick={() => void requestPermission().then((p) => setAllowed(p === "granted" ? "allowed" : "blocked"), () => setAllowed("blocked"))}
            >
              {t("mobile:settings.notifications.ask")}
            </Button>
          </div>
        ) : (
          <p className={css.fact}>{t(`mobile:settings.notifications.${allowed}`)}</p>
        )}
      </Group>
    </>
  );
}

const PROVIDERS: [string, string][] = [
  ["https://openrouter.ai/api/v1", "OpenRouter"],
  ["https://api.openai.com/v1", "OpenAI"],
  ["https://api.anthropic.com/v1", "Anthropic"],
];

export function AiPage({ s }: { s: Settings }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const { data: status } = useAiStatus();
  const server = useConnection((c) => c.mode === "server");
  const [edit, setEdit] = useState<"key" | "model" | null>(null);
  const [text, setText] = useState("");
  const known = PROVIDERS.some(([url]) => url === s.aiBaseUrl);
  const open = (what: "key" | "model") => {
    setText(what === "model" ? s.aiModel : "");
    setEdit(what);
  };
  const submit = async () => {
    const what = edit;
    setEdit(null);
    if (what === "model") return save({ aiModel: text.trim() });
    try {
      await call("set_ai_key", { apiKey: text.trim() });
      useUi.getState().pushToast({ kind: "info", message: t(text.trim() ? "settings:ai.keySaved" : "settings:ai.keyCleared") });
      void queryClient.invalidateQueries({ queryKey: ["aiStatus"] });
    } catch (err) {
      useUi.getState().pushToast({ kind: "error", message: errorMessage(err) });
    }
  };
  return (
    <>
      <Group title={t("mobile:settings.ai.provider")} scope="shared" note={t(server ? "mobile:settings.ai.keyServer" : "mobile:settings.ai.keyDirect")}>
        <PickRow
          label={t("settings:ai.providerLabel")}
          value={s.aiBaseUrl}
          options={known ? PROVIDERS : [...PROVIDERS, [s.aiBaseUrl, s.aiBaseUrl || t("settings:ai.customProvider")]]}
          onChange={(aiBaseUrl) => {
            save({ aiBaseUrl });
            void queryClient.invalidateQueries({ queryKey: ["aiStatus"] });
          }}
        />
        <LinkRow label={t("mobile:settings.ai.key")} detail={status && t(status.configured ? "mobile:settings.ai.keySet" : "mobile:settings.ai.keyMissing")} onClick={() => open("key")} />
        <LinkRow label={t("mobile:settings.ai.model")} detail={s.aiModel} onClick={() => open("model")} />
        <Flip s={s} k="aiZeroRetention" label={t("settings:ai.zeroRetentionLabel")} hint={t("mobile:settings.ai.retentionHint")} />
      </Group>
      <Group title={t("mobile:settings.ai.writing")} scope="shared">
        <Flip s={s} k="aiQuickReplies" label={t("settings:ai.quickRepliesLabel")} hint={t("mobile:settings.ai.repliesHint")} />
        <Flip s={s} k="voiceDrafting" label={t("settings:voice.draftLabel")} hint={t("mobile:settings.ai.voiceHint")} />
      </Group>
      <Group title={t("mobile:settings.ai.reading")} scope="shared">
        <Flip s={s} k="aiCategorize" label={t("settings:ai.categorizeLabel")} hint={t("mobile:settings.ai.sortHint")} />
        <Flip s={s} k="translateOffer" label={t("settings:translate.offer")} />
      </Group>
      {edit && (
        <PaneSheet title={t(`mobile:settings.ai.${edit}`)} onClose={() => setEdit(null)}>
          <form
            className={css.column}
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            {edit === "key" ? (
              <PasswordField label={t("mobile:settings.ai.key")} description={t("mobile:settings.ai.keyHint")} autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} />
            ) : (
              <Input label={t("mobile:settings.ai.model")} autoComplete="off" autoCapitalize="none" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} />
            )}
            <Button type="submit" size="lg">{t("mobile:settings.ai.save")}</Button>
          </form>
        </PaneSheet>
      )}
    </>
  );
}
