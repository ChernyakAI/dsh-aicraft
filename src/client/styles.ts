/**
 * FILE: plugin/src/client/styles.ts
 * DESCRIPTION: Compose the presentation rules shared by panel, portals and editor windows
 */
import { confirmationStyles, taskActionStyles } from './action-styles.ts'
import { initProjectStyles, refreshStyles, viewTabStyles } from './panel.tsx'
import { taskMenuStyles } from './pickers.tsx'
import { stepMenuStyles } from './task-view.tsx'
import { aicraftTextStyles } from './theme-text.ts'

export const aicraftStyles = [
  aicraftTextStyles,
  confirmationStyles,
  stepMenuStyles,
  initProjectStyles,
  taskMenuStyles,
  viewTabStyles,
  taskActionStyles,
  refreshStyles,
].join('\n')
