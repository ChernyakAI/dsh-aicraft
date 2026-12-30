/**
 * FILE: plugin/src/mcp-access/mcp-profile-data.ts
 * DESCRIPTION: Persisted MCP profile and its secret-free settings contract
 */
import { z } from 'zod'
import { bindConnection, transport, type AccessIssue, type Authorization, type TokenMode } from './mcp-policy.ts'

export const nameSchema = z.string().regex(/^[A-Za-z0-9_-]{1,32}$/)
export const refSchema = z.string().regex(/^AICRAFT_MCP_[a-f0-9]{32}$/)
export const actionIdSchema = z.uuid()
export const resultHistoryLimit = 32
const actionReason = z.enum([
  'profile', 'invalidDocument', 'stale', 'external', 'mode', 'name', 'url', 'occupied', 'token',
  'recipientRequired', 'httpDataRequired', 'httpTokenRequired',
  'credentials', 'registration', 'cleanup', 'removalUnknown', 'restore', 'pending', 'pendingConflict', 'operation',
])
const finalResult = z.strictObject({
  id: actionIdSchema, outcome: z.enum(['confirmed', 'rejected']), reason: actionReason.optional(),
  subject: nameSchema.optional(), affected: z.array(nameSchema).optional(),
})
export const urlSchema = z.string().refine(value => transport(value) !== undefined)
/** Types offered when adding a connection and returned to settings.*/
export const connectionTypeSchema = z.enum(['edt-mcp', 'v8std', 'vanessa-automation', 'custom'])
export type McpConnectionType = z.infer<typeof connectionTypeSchema>

/** Confirmed availability of each packaged skill source for a native turn.*/
export const noPackagedSkills = Object.freeze({ materials: false, 'edt-mcp': false, 'vanessa-automation': false })
export type PackagedSkillAvailability = Readonly<Record<keyof typeof noPackagedSkills, boolean>>

const legacyConnection = z.strictObject({
  name: nameSchema, url: urlSchema, enabled: z.boolean(), tokenRef: refSchema.optional(),
  connectionType: z.string().optional(),
})
const connection = legacyConnection.extend({
  binding: z.strictObject({ url: urlSchema, tokenRef: refSchema.optional(), httpAccepted: z.boolean() }).optional(),
})

/** Apply one version to the confirmed list and both snapshots.*/
function documentSchema<V extends 1 | 2, R extends typeof connection | typeof legacyConnection>(version: V, row: R) {
  const settings = z.strictObject({
    mode: z.boolean(), presetEnabled: z.boolean(),
    connections: z.array(row).refine(rows => new Set(rows.map(item => item.name)).size === rows.length),
  })
  return settings.extend({
    version: z.literal(version), revision: z.string(), retiredKeys: z.array(refSchema),
    unverifiedKeys: z.array(refSchema).optional(),
    recentResults: z.array(finalResult).max(resultHistoryLimit).optional(),
    pending: z.strictObject({
      phase: z.enum(['prepared', 'applying']), id: actionIdSchema, kind: z.enum(['mode', 'preset', 'save', 'toggle', 'remove']),
      source: z.string(), before: settings, target: settings, affected: z.array(nameSchema),
      proposedKey: refSchema.optional(), keyStored: z.boolean(),
    }).optional(),
  })
}
const legacy = documentSchema(1, legacyConnection)
const current = documentSchema(2, connection)
/** Select one strict persisted version before any preparation.*/
export const profileSchema = z.discriminatedUnion('version', [legacy, current])

/** Pin each original pair independently, including disabled rows, without granting HTTP consent.
 */
export function migrateProfile(data: z.infer<typeof legacy>): Profile {
  const migrate = (snapshot: Settings) => ({
    ...snapshot, connections: snapshot.connections.map(row => bindConnection(row, false)),
  })
  const pending = data.pending
  return { ...data, ...migrate(data), version: 2,
    pending: pending && { ...pending, before: migrate(pending.before), target: migrate(pending.target) } }
}
export type Connection = z.infer<typeof connection>

/** Project the persisted type to a settings label.*/
export function effectiveConnectionType(row: Connection): McpConnectionType {
  return connectionTypeSchema.safeParse(row.connectionType).data ?? 'custom'
}
export type Profile = z.infer<typeof current>
export type Pending = NonNullable<Profile['pending']>
export type Settings = Pending['before']
export type FinalMcpActionResult = z.infer<typeof finalResult>
export type McpActionReason = z.infer<typeof actionReason>

export interface McpActionResult extends Omit<FinalMcpActionResult, 'outcome'> {
  outcome: FinalMcpActionResult['outcome'] | 'partial' | 'unknown'
}

/** Describe the current request independently of the numbered action.*/
export type McpDelivery =
  | { id: string; status: 'processed' | 'replayed' }
  | { id: string; status: 'refused'; reason: McpActionReason }

/** Settings command fields shared by the draft and the Remote entry.*/
export interface McpProfileActionInput {
  kind: 'mode' | 'preset' | 'save' | 'toggle' | 'remove'
  revision: string
  name?: string
  previousName?: string
  url?: string
  connectionType?: McpConnectionType
  enabled?: boolean
  confirmed?: string[]
  tokenMode?: TokenMode
  httpConsent?: { actionId: string; name: string; url: string; authorization: Authorization }
  token?: string
}

export interface McpProfileAction extends McpProfileActionInput {
  id: string
}

/** Separate the grant, live connection state and last exchange failure.*/
export interface McpProfileRow {
  name: string
  url: string
  connectionType: McpConnectionType
  enabled: boolean
  hasToken: boolean
  httpAllowed: boolean
  tokenRecipientUrl?: string
  accessIssue?: AccessIssue
  exchangeIssue?: 'redirect' | 'tlsTrust' | 'tlsName'
  repairEnable?: true
  status: 'inactive' | 'connecting' | 'connected' | 'unavailable' | 'unknown'
  presetNameConflict?: true
}

export interface McpProfileView {
  /** Effective launch permission. Null means the profile cannot confirm the choice. */
  edtPresetAllowed: boolean | null
  revision: string
  mode: boolean
  presetEnabled: boolean
  connections: McpProfileRow[]
  presetToolConflicts?: string[]
  disableNames: string[]
  outcome: 'ready' | 'rejected' | 'partial' | 'unknown' | 'unavailable'
  reason?: McpActionReason
  subject?: string
  affected?: string[]
  delivery?: McpDelivery
  actionResult?: McpActionResult
}

/** Safe full snapshot for the task panel.*/
export type McpPanelSnapshot =
  | { state: 'unavailable' }
  | { state: 'available'; mode: boolean; connections: McpPanelRow[] }

/** Display fields only, with no endpoint or credential reference.*/
export interface McpPanelRow {
  name: string
  enabled: boolean
  toolCount: number | null
}

/** Metadata from the same packaged skill consumed by DSH.*/
export interface BundledEdtMcpSkill {
  name: string
  description: string
  repository?: string
}
