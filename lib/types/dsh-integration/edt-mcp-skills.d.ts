/**
 * FILE: plugin/src/dsh-integration/edt-mcp-skills.ts
 * DESCRIPTION: Read the installed preset's packaged skill metadata
 */
import type { Context } from '@deepseek-ai/cordis';
import type { SkillCandidate, SkillDefinition, SkillLookupOptions, SkillProviderControl, SkillProviderObservation } from '@deepseek-ai/dsh-skill';
import type { BundledEdtMcpSkill } from '../mcp-access/mcp-profile-data.ts';
/** Resolve the same native package-only provider for the preset and the settings catalog.*/
export declare function loadEdtSkillProvider(): Promise<{
    FileSystemSkillProvider: new (ctx: Context, control: SkillProviderControl, config: {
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
export declare function readEdtMcpSkills(ctx: Context): Promise<BundledEdtMcpSkill[]>;
