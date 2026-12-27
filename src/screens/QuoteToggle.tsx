import { useTranslation } from "react-i18next";
import { TextButton } from "../ui/basics";

export function QuoteToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const { t } = useTranslation("mobile");
  return (
    <TextButton className="mt-3" aria-expanded={open} onClick={onToggle}>
      {t(open ? "hideQuoted" : "quoted")}
    </TextButton>
  );
}
