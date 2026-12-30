/**
 * FILE: plugin/src/client/journal-styles.ts
 * DESCRIPTION: Preserve journal capacity, native conversation actions and running text
 */
export const journalStyles = `
.aicraft-journal-group { flex: 0 0 auto; min-width: 0; }
button.aicraft-ui-journal-toggle {
  display: flex;
  align-items: center;
  gap: 6px;
  border: 0;
  padding: 6px var(--aicraft-panel-inline-padding);
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.aicraft-run-history {
  overflow-y: auto;
  overscroll-behavior-y: contain;
  scrollbar-gutter: stable;
  padding: 0 var(--aicraft-panel-inline-padding);
  box-sizing: border-box;
  position: relative;
}
.aicraft-ui-journal-record { padding: 6px 0; overflow-wrap: anywhere; }
.aicraft-ui-journal-actions { display: flex; align-items: center; gap: var(--aicraft-action-gap); }
button.aicraft-ui-caller, button.aicraft-ui-journal-action { flex-shrink: 0; }
.aicraft-ui-journal-meta { font-size: var(--aicraft-caption-size); margin: 4px 0 0; }
button.aicraft-ui-journal-more, button.aicraft-ui-journal-measure {
  text-align: left;
  border: 0;
  padding: 8px 0;
  font: inherit;
}
button.aicraft-ui-journal-more {
  width: 100%;
  background: transparent;
  color: inherit;
  text-decoration: underline;
  cursor: pointer;
}
/* The absolute measurement uses the padding box while the visible link fills the content box. */
button.aicraft-ui-journal-measure {
  position: absolute;
  top: 0;
  left: var(--aicraft-panel-inline-padding);
  width: calc(100% - 2 * var(--aicraft-panel-inline-padding));
  visibility: hidden;
  pointer-events: none;
}
@keyframes aicraft-run-wave {
  from { background-position: 100% 0; }
  to { background-position: 0% 0; }
}
/* Animate only the text colour, without a duplicate layer or glyph motion. */
.aicraft-run-wave {
  background-image: linear-gradient(110deg, var(--dsw-alias-label-primary) 40%, var(--dsw-alias-label-secondary) 50%, var(--dsw-alias-label-primary) 60%);
  background-size: 250% 100%;
  background-clip: text;
  -webkit-background-clip: text;
  color: transparent;
  animation: aicraft-run-wave 2.8s linear infinite;
}
`
