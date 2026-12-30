/**
 * FILE: plugin/src/mcp-access/mcp-profile-data.ts
 * DESCRIPTION: Persisted MCP profile and its secret-free settings contract
 */
import { z } from 'zod';
import { type AccessIssue, type Authorization, type TokenMode } from './mcp-policy.ts';
export declare const nameSchema: z.ZodString;
export declare const refSchema: z.ZodString;
export declare const actionIdSchema: z.ZodUUID;
export declare const resultHistoryLimit = 32;
declare const actionReason: z.ZodEnum<{
    pending: "pending";
    registration: "registration";
    name: "name";
    operation: "operation";
    recipientRequired: "recipientRequired";
    httpDataRequired: "httpDataRequired";
    httpTokenRequired: "httpTokenRequired";
    url: "url";
    token: "token";
    profile: "profile";
    invalidDocument: "invalidDocument";
    stale: "stale";
    external: "external";
    mode: "mode";
    occupied: "occupied";
    credentials: "credentials";
    cleanup: "cleanup";
    removalUnknown: "removalUnknown";
    restore: "restore";
    pendingConflict: "pendingConflict";
}>;
declare const finalResult: z.ZodObject<{
    id: z.ZodUUID;
    outcome: z.ZodEnum<{
        confirmed: "confirmed";
        rejected: "rejected";
    }>;
    reason: z.ZodOptional<z.ZodEnum<{
        pending: "pending";
        registration: "registration";
        name: "name";
        operation: "operation";
        recipientRequired: "recipientRequired";
        httpDataRequired: "httpDataRequired";
        httpTokenRequired: "httpTokenRequired";
        url: "url";
        token: "token";
        profile: "profile";
        invalidDocument: "invalidDocument";
        stale: "stale";
        external: "external";
        mode: "mode";
        occupied: "occupied";
        credentials: "credentials";
        cleanup: "cleanup";
        removalUnknown: "removalUnknown";
        restore: "restore";
        pendingConflict: "pendingConflict";
    }>>;
    subject: z.ZodOptional<z.ZodString>;
    affected: z.ZodOptional<z.ZodArray<z.ZodString>>;
}, z.core.$strict>;
export declare const urlSchema: z.ZodString;
/** Types offered when adding a connection and returned to settings.*/
export declare const connectionTypeSchema: z.ZodEnum<{
    custom: "custom";
    "edt-mcp": "edt-mcp";
    v8std: "v8std";
    "vanessa-automation": "vanessa-automation";
}>;
export type McpConnectionType = z.infer<typeof connectionTypeSchema>;
/** Confirmed availability of each packaged skill source for a native turn.*/
export declare const noPackagedSkills: Readonly<{
    materials: false;
    'edt-mcp': false;
    'vanessa-automation': false;
}>;
export type PackagedSkillAvailability = Readonly<Record<keyof typeof noPackagedSkills, boolean>>;
declare const connection: z.ZodObject<{
    name: z.ZodString;
    url: z.ZodString;
    enabled: z.ZodBoolean;
    tokenRef: z.ZodOptional<z.ZodString>;
    connectionType: z.ZodOptional<z.ZodString>;
    binding: z.ZodOptional<z.ZodObject<{
        url: z.ZodString;
        tokenRef: z.ZodOptional<z.ZodString>;
        httpAccepted: z.ZodBoolean;
    }, z.core.$strict>>;
}, z.core.$strict>;
declare const legacy: z.ZodObject<{
    mode: z.ZodBoolean;
    presetEnabled: z.ZodBoolean;
    connections: z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        url: z.ZodString;
        enabled: z.ZodBoolean;
        tokenRef: z.ZodOptional<z.ZodString>;
        connectionType: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    version: z.ZodLiteral<1>;
    revision: z.ZodString;
    retiredKeys: z.ZodArray<z.ZodString>;
    unverifiedKeys: z.ZodOptional<z.ZodArray<z.ZodString>>;
    recentResults: z.ZodOptional<z.ZodArray<z.ZodObject<{
        id: z.ZodUUID;
        outcome: z.ZodEnum<{
            confirmed: "confirmed";
            rejected: "rejected";
        }>;
        reason: z.ZodOptional<z.ZodEnum<{
            pending: "pending";
            registration: "registration";
            name: "name";
            operation: "operation";
            recipientRequired: "recipientRequired";
            httpDataRequired: "httpDataRequired";
            httpTokenRequired: "httpTokenRequired";
            url: "url";
            token: "token";
            profile: "profile";
            invalidDocument: "invalidDocument";
            stale: "stale";
            external: "external";
            mode: "mode";
            occupied: "occupied";
            credentials: "credentials";
            cleanup: "cleanup";
            removalUnknown: "removalUnknown";
            restore: "restore";
            pendingConflict: "pendingConflict";
        }>>;
        subject: z.ZodOptional<z.ZodString>;
        affected: z.ZodOptional<z.ZodArray<z.ZodString>>;
    }, z.core.$strict>>>;
    pending: z.ZodOptional<z.ZodObject<{
        phase: z.ZodEnum<{
            prepared: "prepared";
            applying: "applying";
        }>;
        id: z.ZodUUID;
        kind: z.ZodEnum<{
            save: "save";
            preset: "preset";
            toggle: "toggle";
            mode: "mode";
            remove: "remove";
        }>;
        source: z.ZodString;
        before: z.ZodObject<{
            mode: z.ZodBoolean;
            presetEnabled: z.ZodBoolean;
            connections: z.ZodArray<z.ZodObject<{
                name: z.ZodString;
                url: z.ZodString;
                enabled: z.ZodBoolean;
                tokenRef: z.ZodOptional<z.ZodString>;
                connectionType: z.ZodOptional<z.ZodString>;
            }, z.core.$strict>>;
        }, z.core.$strict>;
        target: z.ZodObject<{
            mode: z.ZodBoolean;
            presetEnabled: z.ZodBoolean;
            connections: z.ZodArray<z.ZodObject<{
                name: z.ZodString;
                url: z.ZodString;
                enabled: z.ZodBoolean;
                tokenRef: z.ZodOptional<z.ZodString>;
                connectionType: z.ZodOptional<z.ZodString>;
            }, z.core.$strict>>;
        }, z.core.$strict>;
        affected: z.ZodArray<z.ZodString>;
        proposedKey: z.ZodOptional<z.ZodString>;
        keyStored: z.ZodBoolean;
    }, z.core.$strict>>;
}, z.core.$strict>;
declare const current: z.ZodObject<{
    mode: z.ZodBoolean;
    presetEnabled: z.ZodBoolean;
    connections: z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        url: z.ZodString;
        enabled: z.ZodBoolean;
        tokenRef: z.ZodOptional<z.ZodString>;
        connectionType: z.ZodOptional<z.ZodString>;
        binding: z.ZodOptional<z.ZodObject<{
            url: z.ZodString;
            tokenRef: z.ZodOptional<z.ZodString>;
            httpAccepted: z.ZodBoolean;
        }, z.core.$strict>>;
    }, z.core.$strict>>;
    version: z.ZodLiteral<2>;
    revision: z.ZodString;
    retiredKeys: z.ZodArray<z.ZodString>;
    unverifiedKeys: z.ZodOptional<z.ZodArray<z.ZodString>>;
    recentResults: z.ZodOptional<z.ZodArray<z.ZodObject<{
        id: z.ZodUUID;
        outcome: z.ZodEnum<{
            confirmed: "confirmed";
            rejected: "rejected";
        }>;
        reason: z.ZodOptional<z.ZodEnum<{
            pending: "pending";
            registration: "registration";
            name: "name";
            operation: "operation";
            recipientRequired: "recipientRequired";
            httpDataRequired: "httpDataRequired";
            httpTokenRequired: "httpTokenRequired";
            url: "url";
            token: "token";
            profile: "profile";
            invalidDocument: "invalidDocument";
            stale: "stale";
            external: "external";
            mode: "mode";
            occupied: "occupied";
            credentials: "credentials";
            cleanup: "cleanup";
            removalUnknown: "removalUnknown";
            restore: "restore";
            pendingConflict: "pendingConflict";
        }>>;
        subject: z.ZodOptional<z.ZodString>;
        affected: z.ZodOptional<z.ZodArray<z.ZodString>>;
    }, z.core.$strict>>>;
    pending: z.ZodOptional<z.ZodObject<{
        phase: z.ZodEnum<{
            prepared: "prepared";
            applying: "applying";
        }>;
        id: z.ZodUUID;
        kind: z.ZodEnum<{
            save: "save";
            preset: "preset";
            toggle: "toggle";
            mode: "mode";
            remove: "remove";
        }>;
        source: z.ZodString;
        before: z.ZodObject<{
            mode: z.ZodBoolean;
            presetEnabled: z.ZodBoolean;
            connections: z.ZodArray<z.ZodObject<{
                name: z.ZodString;
                url: z.ZodString;
                enabled: z.ZodBoolean;
                tokenRef: z.ZodOptional<z.ZodString>;
                connectionType: z.ZodOptional<z.ZodString>;
                binding: z.ZodOptional<z.ZodObject<{
                    url: z.ZodString;
                    tokenRef: z.ZodOptional<z.ZodString>;
                    httpAccepted: z.ZodBoolean;
                }, z.core.$strict>>;
            }, z.core.$strict>>;
        }, z.core.$strict>;
        target: z.ZodObject<{
            mode: z.ZodBoolean;
            presetEnabled: z.ZodBoolean;
            connections: z.ZodArray<z.ZodObject<{
                name: z.ZodString;
                url: z.ZodString;
                enabled: z.ZodBoolean;
                tokenRef: z.ZodOptional<z.ZodString>;
                connectionType: z.ZodOptional<z.ZodString>;
                binding: z.ZodOptional<z.ZodObject<{
                    url: z.ZodString;
                    tokenRef: z.ZodOptional<z.ZodString>;
                    httpAccepted: z.ZodBoolean;
                }, z.core.$strict>>;
            }, z.core.$strict>>;
        }, z.core.$strict>;
        affected: z.ZodArray<z.ZodString>;
        proposedKey: z.ZodOptional<z.ZodString>;
        keyStored: z.ZodBoolean;
    }, z.core.$strict>>;
}, z.core.$strict>;
/** Select one strict persisted version before any preparation.*/
export declare const profileSchema: z.ZodDiscriminatedUnion<[z.ZodObject<{
    mode: z.ZodBoolean;
    presetEnabled: z.ZodBoolean;
    connections: z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        url: z.ZodString;
        enabled: z.ZodBoolean;
        tokenRef: z.ZodOptional<z.ZodString>;
        connectionType: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    version: z.ZodLiteral<1>;
    revision: z.ZodString;
    retiredKeys: z.ZodArray<z.ZodString>;
    unverifiedKeys: z.ZodOptional<z.ZodArray<z.ZodString>>;
    recentResults: z.ZodOptional<z.ZodArray<z.ZodObject<{
        id: z.ZodUUID;
        outcome: z.ZodEnum<{
            confirmed: "confirmed";
            rejected: "rejected";
        }>;
        reason: z.ZodOptional<z.ZodEnum<{
            pending: "pending";
            registration: "registration";
            name: "name";
            operation: "operation";
            recipientRequired: "recipientRequired";
            httpDataRequired: "httpDataRequired";
            httpTokenRequired: "httpTokenRequired";
            url: "url";
            token: "token";
            profile: "profile";
            invalidDocument: "invalidDocument";
            stale: "stale";
            external: "external";
            mode: "mode";
            occupied: "occupied";
            credentials: "credentials";
            cleanup: "cleanup";
            removalUnknown: "removalUnknown";
            restore: "restore";
            pendingConflict: "pendingConflict";
        }>>;
        subject: z.ZodOptional<z.ZodString>;
        affected: z.ZodOptional<z.ZodArray<z.ZodString>>;
    }, z.core.$strict>>>;
    pending: z.ZodOptional<z.ZodObject<{
        phase: z.ZodEnum<{
            prepared: "prepared";
            applying: "applying";
        }>;
        id: z.ZodUUID;
        kind: z.ZodEnum<{
            save: "save";
            preset: "preset";
            toggle: "toggle";
            mode: "mode";
            remove: "remove";
        }>;
        source: z.ZodString;
        before: z.ZodObject<{
            mode: z.ZodBoolean;
            presetEnabled: z.ZodBoolean;
            connections: z.ZodArray<z.ZodObject<{
                name: z.ZodString;
                url: z.ZodString;
                enabled: z.ZodBoolean;
                tokenRef: z.ZodOptional<z.ZodString>;
                connectionType: z.ZodOptional<z.ZodString>;
            }, z.core.$strict>>;
        }, z.core.$strict>;
        target: z.ZodObject<{
            mode: z.ZodBoolean;
            presetEnabled: z.ZodBoolean;
            connections: z.ZodArray<z.ZodObject<{
                name: z.ZodString;
                url: z.ZodString;
                enabled: z.ZodBoolean;
                tokenRef: z.ZodOptional<z.ZodString>;
                connectionType: z.ZodOptional<z.ZodString>;
            }, z.core.$strict>>;
        }, z.core.$strict>;
        affected: z.ZodArray<z.ZodString>;
        proposedKey: z.ZodOptional<z.ZodString>;
        keyStored: z.ZodBoolean;
    }, z.core.$strict>>;
}, z.core.$strict>, z.ZodObject<{
    mode: z.ZodBoolean;
    presetEnabled: z.ZodBoolean;
    connections: z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        url: z.ZodString;
        enabled: z.ZodBoolean;
        tokenRef: z.ZodOptional<z.ZodString>;
        connectionType: z.ZodOptional<z.ZodString>;
        binding: z.ZodOptional<z.ZodObject<{
            url: z.ZodString;
            tokenRef: z.ZodOptional<z.ZodString>;
            httpAccepted: z.ZodBoolean;
        }, z.core.$strict>>;
    }, z.core.$strict>>;
    version: z.ZodLiteral<2>;
    revision: z.ZodString;
    retiredKeys: z.ZodArray<z.ZodString>;
    unverifiedKeys: z.ZodOptional<z.ZodArray<z.ZodString>>;
    recentResults: z.ZodOptional<z.ZodArray<z.ZodObject<{
        id: z.ZodUUID;
        outcome: z.ZodEnum<{
            confirmed: "confirmed";
            rejected: "rejected";
        }>;
        reason: z.ZodOptional<z.ZodEnum<{
            pending: "pending";
            registration: "registration";
            name: "name";
            operation: "operation";
            recipientRequired: "recipientRequired";
            httpDataRequired: "httpDataRequired";
            httpTokenRequired: "httpTokenRequired";
            url: "url";
            token: "token";
            profile: "profile";
            invalidDocument: "invalidDocument";
            stale: "stale";
            external: "external";
            mode: "mode";
            occupied: "occupied";
            credentials: "credentials";
            cleanup: "cleanup";
            removalUnknown: "removalUnknown";
            restore: "restore";
            pendingConflict: "pendingConflict";
        }>>;
        subject: z.ZodOptional<z.ZodString>;
        affected: z.ZodOptional<z.ZodArray<z.ZodString>>;
    }, z.core.$strict>>>;
    pending: z.ZodOptional<z.ZodObject<{
        phase: z.ZodEnum<{
            prepared: "prepared";
            applying: "applying";
        }>;
        id: z.ZodUUID;
        kind: z.ZodEnum<{
            save: "save";
            preset: "preset";
            toggle: "toggle";
            mode: "mode";
            remove: "remove";
        }>;
        source: z.ZodString;
        before: z.ZodObject<{
            mode: z.ZodBoolean;
            presetEnabled: z.ZodBoolean;
            connections: z.ZodArray<z.ZodObject<{
                name: z.ZodString;
                url: z.ZodString;
                enabled: z.ZodBoolean;
                tokenRef: z.ZodOptional<z.ZodString>;
                connectionType: z.ZodOptional<z.ZodString>;
                binding: z.ZodOptional<z.ZodObject<{
                    url: z.ZodString;
                    tokenRef: z.ZodOptional<z.ZodString>;
                    httpAccepted: z.ZodBoolean;
                }, z.core.$strict>>;
            }, z.core.$strict>>;
        }, z.core.$strict>;
        target: z.ZodObject<{
            mode: z.ZodBoolean;
            presetEnabled: z.ZodBoolean;
            connections: z.ZodArray<z.ZodObject<{
                name: z.ZodString;
                url: z.ZodString;
                enabled: z.ZodBoolean;
                tokenRef: z.ZodOptional<z.ZodString>;
                connectionType: z.ZodOptional<z.ZodString>;
                binding: z.ZodOptional<z.ZodObject<{
                    url: z.ZodString;
                    tokenRef: z.ZodOptional<z.ZodString>;
                    httpAccepted: z.ZodBoolean;
                }, z.core.$strict>>;
            }, z.core.$strict>>;
        }, z.core.$strict>;
        affected: z.ZodArray<z.ZodString>;
        proposedKey: z.ZodOptional<z.ZodString>;
        keyStored: z.ZodBoolean;
    }, z.core.$strict>>;
}, z.core.$strict>], "version">;
/** Pin each original pair independently, including disabled rows, without granting HTTP consent.
 */
export declare function migrateProfile(data: z.infer<typeof legacy>): Profile;
export type Connection = z.infer<typeof connection>;
/** Project the persisted type to a settings label.*/
export declare function effectiveConnectionType(row: Connection): McpConnectionType;
export type Profile = z.infer<typeof current>;
export type Pending = NonNullable<Profile['pending']>;
export type Settings = Pending['before'];
export type FinalMcpActionResult = z.infer<typeof finalResult>;
export type McpActionReason = z.infer<typeof actionReason>;
export interface McpActionResult extends Omit<FinalMcpActionResult, 'outcome'> {
    outcome: FinalMcpActionResult['outcome'] | 'partial' | 'unknown';
}
/** Describe the current request independently of the numbered action.*/
export type McpDelivery = {
    id: string;
    status: 'processed' | 'replayed';
} | {
    id: string;
    status: 'refused';
    reason: McpActionReason;
};
/** Settings command fields shared by the draft and the Remote entry.*/
export interface McpProfileActionInput {
    kind: 'mode' | 'preset' | 'save' | 'toggle' | 'remove';
    revision: string;
    name?: string;
    previousName?: string;
    url?: string;
    connectionType?: McpConnectionType;
    enabled?: boolean;
    confirmed?: string[];
    tokenMode?: TokenMode;
    httpConsent?: {
        actionId: string;
        name: string;
        url: string;
        authorization: Authorization;
    };
    token?: string;
}
export interface McpProfileAction extends McpProfileActionInput {
    id: string;
}
/** Separate the grant, live connection state and last exchange failure.*/
export interface McpProfileRow {
    name: string;
    url: string;
    connectionType: McpConnectionType;
    enabled: boolean;
    hasToken: boolean;
    httpAllowed: boolean;
    tokenRecipientUrl?: string;
    accessIssue?: AccessIssue;
    exchangeIssue?: 'redirect' | 'tlsTrust' | 'tlsName';
    repairEnable?: true;
    status: 'inactive' | 'connecting' | 'connected' | 'unavailable' | 'unknown';
    presetNameConflict?: true;
}
export interface McpProfileView {
    /** Effective launch permission. Null means the profile cannot confirm the choice. */
    edtPresetAllowed: boolean | null;
    revision: string;
    mode: boolean;
    presetEnabled: boolean;
    connections: McpProfileRow[];
    presetToolConflicts?: string[];
    disableNames: string[];
    outcome: 'ready' | 'rejected' | 'partial' | 'unknown' | 'unavailable';
    reason?: McpActionReason;
    subject?: string;
    affected?: string[];
    delivery?: McpDelivery;
    actionResult?: McpActionResult;
}
/** Safe full snapshot for the task panel.*/
export type McpPanelSnapshot = {
    state: 'unavailable';
} | {
    state: 'available';
    mode: boolean;
    connections: McpPanelRow[];
};
/** Display fields only, with no endpoint or credential reference.*/
export interface McpPanelRow {
    name: string;
    enabled: boolean;
    toolCount: number | null;
}
/** Metadata from the same packaged skill consumed by DSH.*/
export interface BundledEdtMcpSkill {
    name: string;
    description: string;
    repository?: string;
}
export {};
