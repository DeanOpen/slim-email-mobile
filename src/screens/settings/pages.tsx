import { UNDO_SECONDS } from "@core/lib/undoSend";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Minus, Plus } from "lucide-react";
import { isPermissionGranted, requestPermission } from "@tauri-apps/plugin-notification";
import { Button } from "@kit/button/button";
import { SUPPORTED_LANGUAGES, setLanguage } from "@core/i18n";
import type { Settings } from "@core/ipc/types";
import { ACCENT_PRESETS, accentHex, isCustomAccent } from "@core/lib/accent";
import { REGION_FORMATS } from "@core/lib/dateLocale";
import { FONT_PRESETS, normalizeFontFamily } from "@core/lib/font";
import { stepZoom, ZOOM_LEVELS, zoomPercent } from "@core/lib/zoom";
import { ChipGroup } from "../../kit/chip-group/chip-group";
import { IconButton } from "../../ui/basics";
import { DEMO } from "../../demo/mode";
import { useConnection } from "../onboarding/connection";
import { isDark } from "./apply";
import { changedColors, ColorsSheet } from "./colors";
import { Col, Cols, css, Flip, Group, LinkRow, Note, PickRow, save, Segmented, TextRow } from "./parts";
import { HOLDS } from "../../native/notifications";
import { ServerNotifications } from "./notify";
import { OpenTracking } from "./opens";
import { useTargets } from "./rules";

function endonym(code: string) {
  const name = new Intl.DisplayNames([code], { type: "language" }).of(code) ?? code;
  return name.charAt(0).toLocaleUpperCase(code) + name.slice(1);
}

export function Appearance({ s }: { s: Settings }) {
  const { t, i18n } = useTranslation(["mobile", "settings"]);
  const zoom = zoomPercent(s.zoomPercent);
  const dark = isDark(s.theme);
  const [colors, setColors] = useState(false);
  const [own, setOwn] = useState(changedColors);
  return (
    <Cols>
      <Col>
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
        <div className={css.block}>
          <label className={css.colorPick}>
            <span className={css.swatch} data-on={isCustomAccent(s.accentColor) || undefined}>
              <span style={{ background: isCustomAccent(s.accentColor) ? s.accentColor : "var(--surface-muted)" }} />
              <input type="color" value={accentHex(s.accentColor, dark ? "carbon" : "snow")} onChange={(e) => save({ accentColor: e.target.value })} />
            </span>
            {t("settings:accent.custom")}
          </label>
        </div>
        <Flip s={s} k="higherDarkContrast" label={t("settings:darkContrast.label")} hint={t("settings:darkContrast.hint")} />
      </Group>
      <Group title={t("settings:customColors.title")} scope="device">
        <LinkRow label={t("mobile:set.look.colors")} detail={own > 0 ? t("settings:customColors.summaryChanged", { count: own }) : t("mobile:set.standard")} onClick={() => setColors(true)} />
      </Group>
      {colors && <ColorsSheet dark={dark} onClose={() => { setColors(false); setOwn(changedColors()); }} />}
      </Col>
      <Col>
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
          label={t("mobile:set.look.region")}
          hint={t("mobile:set.look.regionHint", { example: new Date().toLocaleDateString(s.dateRegion || i18n.language, { dateStyle: "medium" }) })}
          value={s.dateRegion}
          options={[["", t("settings:dateFormat.sameAsLanguage")], ...REGION_FORMATS.map((r): [string, string] => [r, new Intl.DisplayNames([i18n.language], { type: "language" }).of(r) ?? r])]}
          onChange={(dateRegion) => save({ dateRegion })}
        />
      </Group>
      <Group title={t("settings:font.label")} scope="shared" note={t("settings:font.hint")}>
        <PickRow
          label={t("settings:font.label")}
          value={(FONT_PRESETS as readonly string[]).includes(s.fontFamily) ? s.fontFamily : "custom"}
          options={[...FONT_PRESETS.map((f): [string, string] => [f, f || t("mobile:set.standard")]), ["custom", s.fontFamily && !(FONT_PRESETS as readonly string[]).includes(s.fontFamily) ? s.fontFamily : t("mobile:set.look.otherFont")]]}
          onChange={(fontFamily) => fontFamily !== "custom" && save({ fontFamily })}
        />
        <TextRow code label={t("mobile:set.look.otherFont")} about={t("mobile:set.look.otherFontHint")} placeholder="Poppins" value={(FONT_PRESETS as readonly string[]).includes(s.fontFamily) ? "" : s.fontFamily} onSave={(f) => save({ fontFamily: normalizeFontFamily(f) })} />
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
      </Col>
    </Cols>
  );
}

export function InboxPage({ s }: { s: Settings }) {
  const { t } = useTranslation(["mobile", "settings"]);
  return (
    <>
      <Group title={t("mobile:settings.inbox.list")} scope="shared">
        <Segmented<Settings["tabCounts"]>
          label={t("settings:tabCounts.label")}
          value={s.tabCounts}
          options={[["unread", t("settings:tabCounts.unread")], ["all", t("settings:tabCounts.all")], ["off", t("settings:tabCounts.off")]]}
          onChange={(tabCounts) => save({ tabCounts })}
        />
        <Flip s={s} k="showSenderPhotos" label={t("settings:showSenderPhotos.label")} hint={t("mobile:settings.inbox.photosHint")} />
        <Flip s={s} k="showMessagePreviews" label={t("settings:messagePreviews.label")} hint={t("mobile:set.inbox.previewHint")} />
        <Flip s={s} k="groupByDate" label={t("settings:groupByDate.label")} />
      </Group>
      <Group title={t("mobile:set.inbox.computer")} scope="shared" note={t("mobile:set.inbox.computerHint")}>
        <Segmented<Settings["inboxUi"]>
          label={t("settings:inboxUi.label")}
          value={s.inboxUi}
          options={[["classic", t("settings:inboxUi.classic")], ["avatar", t("settings:inboxUi.avatar")]]}
          onChange={(inboxUi) => save({ inboxUi })}
        />
      </Group>
    </>
  );
}

export function ReadingPage({ s }: { s: Settings }) {
  const { t } = useTranslation(["mobile", "settings"]);
  return (
    <>
      <Group title={t("mobile:set.reading.messages")} scope="shared">
        <Flip s={s} k="expandAllMessages" label={t("settings:expandAllMessages.label")} />
        <Flip s={s} k="loadRemoteImages" label={t("settings:loadRemoteImages.label")} hint={t("mobile:settings.inbox.imagesHint")} />
      </Group>
      <Group title={t("mobile:set.reading.after")} scope="shared">
        <Flip s={s} k="autoAdvance" label={t("mobile:settings.inbox.advance")} hint={t("mobile:settings.inbox.advanceHint")} />
        <Flip s={s} k="archiveMarksRead" label={t("settings:archiveMarksRead.label")} />
        <Flip s={s} k="unsubscribeArchiveOffer" label={t("settings:unsubscribeArchiveOffer.label")} />
      </Group>
    </>
  );
}

export function WritingPage({ s }: { s: Settings }) {
  const { t } = useTranslation(["mobile", "settings"]);
  return (
    <>
      <Group title={t("mobile:settings.inbox.sending")} scope="shared">
        <PickRow
          label={t("mobile:settings.inbox.undo")}
          value={s.undoSendSeconds}
          options={[...new Set([...UNDO_SECONDS, s.undoSendSeconds])].sort((a, b) => a - b).map((n): [number, string] => [n, t("mobile:settings.inbox.seconds", { n })])}
          onChange={(undoSendSeconds) => save({ undoSendSeconds })}
        />
        <Flip s={s} k="leaveAfterReply" label={t("mobile:settings.inbox.leave")} hint={t("mobile:settings.inbox.leaveHint")} />
      </Group>
      <Group title={t("mobile:set.writing.recipients")} scope="shared">
        <Flip s={s} k="contactSuggestAllAccounts" label={t("settings:contactSuggestAllAccounts.label")} hint={t("mobile:set.writing.recipientsHint")} />
      </Group>
      <OpenTracking s={s} />
    </>
  );
}

export function Notifications({ s }: { s: Settings }) {
  const { t } = useTranslation(["mobile", "settings"]);
  const server = useConnection((c) => c.mode === "server") && HOLDS;
  const [allowed, setAllowed] = useState<"allowed" | "ask" | "blocked">("ask");
  useEffect(() => {
    isPermissionGranted().then((ok) => ok && setAllowed("allowed"), () => {});
  }, []);
  const targets = useTargets();
  return (
    <>
      {server ? <ServerNotifications /> : <Note>{t("mobile:settings.notifications.direct")}</Note>}
      <Group title={t(server ? "mobile:notify.everywhere" : "mobile:settings.notifications.new")} scope="shared" note={server ? t("mobile:notify.everywhereNote") : undefined}>
        <Flip s={s} k="notificationsEnabled" label={t("mobile:settings.notifications.enabled")} hint={t("mobile:settings.notifications.enabledHint")} />
        {s.notificationsEnabled && (
          <>
            <PickRow
              label={t("settings:notificationScope.label")}
              value={s.notificationScope}
              options={[
                ["important", t("settings:notificationScope.important")],
                ["all", t("settings:notificationScope.all")],
["tabs", t("settings:notificationScope.tabs")],
              ]}
              onChange={(notificationScope) => save({ notificationScope })}
            />
            {s.notificationScope === "tabs" && (
              <div className={css.block}>
                <p className={css.fieldLabel}>{t("mobile:set.notify.tabs")}</p>
                <ChipGroup label={t("mobile:set.notify.tabs")} multiple options={targets.map(([value, label]) => ({ value, label }))} value={s.notificationTabs} onValueChange={(notificationTabs) => save({ notificationTabs })} />
              </div>
            )}
            {/* With a server each device has its own choice, above. */}
            {!server && <Flip s={s} k="notificationBodyExcerpt" label={t("settings:notificationExcerpt.label")} />}
          </>
        )}
      </Group>
      <Group title={t("mobile:settings.notifications.sounds")} scope="shared">
        <Flip s={s} k="soundEnabled" label={t("settings:sound.label")} />
        <Flip s={s} k="sendSoundEnabled" label={t("settings:sendSound.label")} />
        <Flip s={s} k="copyVerificationCodes" label={t("settings:verificationCodes.label")} hint={t("mobile:settings.notifications.codesHint")} />
      </Group>
      {!DEMO && <Group title={t("mobile:settings.notifications.permission")} scope="device" note={t("mobile:settings.notifications.permissionHint")}>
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
      </Group>}
    </>
  );
}
