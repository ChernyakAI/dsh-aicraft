/**
 * FILE: plugin/src/client/materials-styles.ts
 * DESCRIPTION: Style material groups, stage actions and truncated file names
 */
export const materialsStyles = `
.aicraft-ui-materials { min-width: 0; margin-top: 16px; }
.aicraft-ui-materials-group { border-bottom: 1px solid var(--aicraft-border-subtle, #8090a030); padding: 10px 0; }
.aicraft-ui-materials-title { cursor: pointer; font-size: var(--aicraft-body-size); font-weight: 500; }
.aicraft-ui-materials-count { opacity: 0.55; }
.aicraft-ui-materials-actions { display: flex; justify-content: flex-end; margin-top: 8px; }
.aicraft-ui-materials-empty { font-size: var(--aicraft-caption-size); opacity: 0.65; }
.aicraft-ui-materials-list { list-style: none; margin: 8px 0 0; padding: 0; }
button.aicraft-ui-materials-file { width: 100%; min-width: 0; justify-content: flex-start; font-size: var(--aicraft-body-size); }
.aicraft-ui-materials-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
`
