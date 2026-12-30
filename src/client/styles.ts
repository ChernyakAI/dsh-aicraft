/**
 * FILE: plugin/src/client/styles.ts
 * DESCRIPTION: Compose the presentation rules shared by panel, portals and editor windows
 */
import { sharedStyles } from './shared-styles.ts'
import { panelStyles } from './panel-styles.ts'
import { selectionStyles, taskMenuStyles } from './selection-styles.ts'
import { formStyles } from './form-styles.ts'
import { settingsStyles } from './settings-styles.ts'
import { stageStyles, stepMenuStyles } from './stage-styles.ts'
import { journalStyles } from './journal-styles.ts'
import { footerStyles } from './footer-styles.ts'
import { materialsStyles } from './materials-styles.ts'
import { stepModelStyles } from './step-model-styles.ts'
import { statisticsStyles } from './statistics-styles.ts'
import { confirmationStyles, taskActionStyles } from './action-styles.ts'
import { aicraftTextStyles } from './theme-text.ts'

/** Limit project preparation feedback to the panel.
 */
export const initProjectStyles = `
section[aria-label="AICraft"] .aicraft-init-project {
  background: var(--dsw-alias-interactive-bg-hover);
  border: 1px solid var(--dsw-alias-border-l3);
  transition: background-color 100ms, filter 100ms;
}
section[aria-label="AICraft"] .aicraft-init-project:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-active);
}
section[aria-label="AICraft"] .aicraft-init-project:active:not(:disabled) {
  filter: brightness(0.95);
}
`

/** Use the stage header surface for the view switch.
 */
export const viewTabStyles = `
.aicraft-view-tabs[role="tablist"] {
  background: var(--aicraft-stage-header, var(--dsw-alias-interactive-bg-hover));
}
`

/**
 * Animate only the manual refresh indicator. Busy state belongs to the button.
 */
export const refreshStyles = `
@keyframes aicraft-refresh {
  to { transform: rotate(360deg); }
}
.aicraft-refreshing {
  animation: aicraft-refresh 1s linear infinite;
}
@media (prefers-reduced-motion: reduce) {
  .aicraft-refreshing { animation: none; }
}
`

/** Install defaults before block rules, including menus outside the panel tree.
 */
export const aicraftStyles = [
  sharedStyles,
  panelStyles,
  selectionStyles,
  formStyles,
  settingsStyles,
  stageStyles,
  journalStyles,
  footerStyles,
  materialsStyles,
  stepModelStyles,
  statisticsStyles,
  aicraftTextStyles,
  confirmationStyles,
  stepMenuStyles,
  initProjectStyles,
  taskMenuStyles,
  viewTabStyles,
  taskActionStyles,
  refreshStyles,
].join('\n')
