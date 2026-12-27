/** A light tick under the finger; a firmer one when something lets go. */
export function haptic(strength: "light" | "firm" = "light") {
  navigator.vibrate?.(strength === "light" ? 8 : 12);
}
