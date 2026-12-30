/** Limit project preparation feedback to the panel.
 */
export declare const initProjectStyles = "\nsection[aria-label=\"AICraft\"] .aicraft-init-project {\n  background: var(--dsw-alias-interactive-bg-hover);\n  border: 1px solid var(--dsw-alias-border-l3);\n  transition: background-color 100ms, filter 100ms;\n}\nsection[aria-label=\"AICraft\"] .aicraft-init-project:hover:not(:disabled) {\n  background: var(--dsw-alias-interactive-bg-active);\n}\nsection[aria-label=\"AICraft\"] .aicraft-init-project:active:not(:disabled) {\n  filter: brightness(0.95);\n}\n";
/** Use the stage header surface for the view switch.
 */
export declare const viewTabStyles = "\n.aicraft-view-tabs[role=\"tablist\"] {\n  background: var(--aicraft-stage-header, var(--dsw-alias-interactive-bg-hover));\n}\n";
/**
 * Animate only the manual refresh indicator. Busy state belongs to the button.
 */
export declare const refreshStyles = "\n@keyframes aicraft-refresh {\n  to { transform: rotate(360deg); }\n}\n.aicraft-refreshing {\n  animation: aicraft-refresh 1s linear infinite;\n}\n@media (prefers-reduced-motion: reduce) {\n  .aicraft-refreshing { animation: none; }\n}\n";
/** Install defaults before block rules, including menus outside the panel tree.
 */
export declare const aicraftStyles: string;
