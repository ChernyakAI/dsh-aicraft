/**
 * FILE: plugin/src/themes/control-theme.ts
 * DESCRIPTION: Style shared switch tracks and native destructive confirmations in OneC Dark
 */
export const oneCControlStyles = `
/* Outrank the native Switch class plus state even when DSH installs its styles later. */
:root [role="switch"][aria-checked="true"] {
  background: var(--aicraft-settings-switch-on);
}
/* The DSH plugin-uninstall Modal uses this private CSS Module suffix.
   Only the direct action row of the native Modal is addressed; settings
   dialogs can contain ordinary model-row buttons with the same suffix. */
[role="dialog"] > div > button[class$="_dangerButton"],
[role="dialog"] > div > button[class*="_dangerButton "] {
  color: var(--dsw-alias-state-error-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, transparent);
  box-shadow: inset 0 0 0 0.5px color-mix(in srgb, var(--dsw-alias-state-error-primary) 45%, transparent);
}
[role="dialog"] > div > button[class$="_dangerButton"]:hover:not(:disabled),
[role="dialog"] > div > button[class*="_dangerButton "]:hover:not(:disabled) {
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 18%, transparent);
}
[role="dialog"] > div > button[class$="_dangerButton"]:active:not(:disabled),
[role="dialog"] > div > button[class*="_dangerButton "]:active:not(:disabled) {
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 24%, transparent);
}
`
