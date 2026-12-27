/** The one email in another language, translated by hand. `fr` is the start of the original. */
const RELEASE = {
  fr: "Bonjour B.D.",
  en: "Hello B.D.,\n\nVersion 4.2 of the mobile app went in for review last night, with the new offline mode. The first feedback from the beta is very good: syncing drops from 9 to 3 seconds on average.\n\nCould you read through the translations of the payment screens before Thursday? We want to freeze everything on Friday morning.\n\nThank you in advance, and well done on this sprint.\n\nChloé",
  es: "Hola, B.D.:\n\nLa versión 4.2 de la app móvil se envió anoche a revisión, con el nuevo modo sin conexión. Las primeras opiniones de la beta son muy buenas: la sincronización baja de 9 a 3 segundos de media.\n\n¿Puedes repasar las traducciones de las pantallas de pago antes del jueves? Queremos dejarlo todo cerrado el viernes por la mañana.\n\nGracias de antemano y enhorabuena por este sprint.\n\nChloé",
  vi: "Chào B.D.,\n\nPhiên bản 4.2 của ứng dụng di động đã được gửi đi xét duyệt tối qua, kèm chế độ ngoại tuyến mới. Phản hồi đầu tiên từ bản beta rất tốt: thời gian đồng bộ trung bình giảm từ 9 xuống 3 giây.\n\nBạn có thể đọc lại bản dịch của các màn hình thanh toán trước thứ Năm không? Chúng tôi muốn chốt mọi thứ vào sáng thứ Sáu.\n\nCảm ơn bạn trước, và chúc mừng vì đợt làm việc này.\n\nChloé",
  zh: "B.D. 你好：\n\n移动应用 4.2 版已于昨晚提交审核，并带有新的离线模式。测试版的首批反馈非常好：平均同步时间从 9 秒降到了 3 秒。\n\n你能在周四之前校对一下付款页面的译文吗？我们希望在周五上午全部定稿。\n\n提前感谢，这个冲刺做得很棒。\n\nChloé",
  de: "Hallo B.D.,\n\nVersion 4.2 der mobilen App ist gestern Abend zur Prüfung gegangen, mit dem neuen Offline-Modus. Die ersten Rückmeldungen aus der Beta sind sehr gut: Die Synchronisierung sinkt im Schnitt von 9 auf 3 Sekunden.\n\nKannst du die Übersetzungen der Zahlungsseiten vor Donnerstag durchlesen? Wir möchten am Freitagmorgen alles abschließen.\n\nVielen Dank im Voraus und Glückwunsch zu diesem Sprint.\n\nChloé",
} as const;

/** The translation the demo has, the text itself when it is already in that language, or null. */
export function translationOf(text: string, target: string): string | null {
  const language = target.toLowerCase().split("-")[0];
  if (text === "Good morning") return language === "fr" ? "Bonjour" : text;
  const french = text.startsWith(RELEASE.fr);
  if (language === (french ? "fr" : "en")) return text;
  return french && language in RELEASE ? RELEASE[language as keyof typeof RELEASE] : null;
}
