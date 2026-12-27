const SIGNOFF = /^(best|regards|thanks|thank you|cheers|sincerely|warmly|best regards|kind regards|best wishes|all the best|warm regards|many thanks)[\s,.!]*$/i;

/** A signature brings its own closing, so a trailing "Best," from the model goes. */
export function withoutSignoff(text: string): string {
  const lines = text.trimEnd().split("\n");
  if (lines.length > 1 && SIGNOFF.test(lines.at(-1)!.trim())) lines.pop();
  return lines.join("\n").trimEnd();
}
