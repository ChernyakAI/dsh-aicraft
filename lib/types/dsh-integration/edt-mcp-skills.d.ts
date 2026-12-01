/**
 * FILE: plugin/src/dsh-integration/edt-mcp-skills.ts
 * DESCRIPTION: Read the installed preset's packaged skill metadata
 */
import type { Context } from '@deepseek-ai/cordis';
import type { SkillCandidate, SkillDefinition, SkillLookupOptions, SkillProviderControl, SkillProviderObservation } from '@deepseek-ai/dsh-skill';
import type { BundledEdtMcpSkill } from './mcp-profile-data.ts';
interface DiscoveryContext {
    get(name: string): undefined;
    logger: {
        warn(message: string): void;
    };
}
/** Resolve the same native package-only provider for the preset and the settings catalog.*/
export declare function loadEdtSkillProvider(): Promise<{
    FileSystemSkillProvider: new (ctx: Context | DiscoveryContext, control: SkillProviderControl, config: {
        providerName: string;
        bundledSkillDir: string;
        includeDefaultRoots: boolean;
        watch: boolean;
    }) => {
        name: string;
        list(options: SkillLookupOptions): Promise<SkillCandidate[] | SkillProviderObservation>;
        get(candidate: SkillCandidate, options: SkillLookupOptions): Promise<SkillDefinition | undefined>;
        dispose(): Promise<void>;
    };
    entry: string;
}>;
/**
 * Discover the installed package independently of any chat and retain rejected-file diagnostics.
 */
export declare function readEdtMcpSkills(): Promise<BundledEdtMcpSkill[]>;
export {};
