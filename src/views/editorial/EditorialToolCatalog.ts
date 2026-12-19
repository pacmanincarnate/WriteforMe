/**
 * @module views/editorial/EditorialToolCatalog
 * Tool metadata catalog for the 11-tool XML Manuscript Inspector tab.
 */

export interface ToolMetadataItem {
    id: string;
    label: string;
    desc: string;
}

export const TOOL_METADATA_LIST: readonly ToolMetadataItem[] = [
    {
        id: 'inspect_narrative_hierarchy',
        label: '1. inspect_narrative_hierarchy',
        desc: 'Returns NSG scene contracts, causal edges, and active threads for a scene.'
    },
    {
        id: 'get_epistemic_ledger',
        label: '2. get_epistemic_ledger',
        desc: 'Queries GESM knowledge state and dramatic irony secrets at a scene boundary.'
    },
    {
        id: 'trace_thread_or_motif',
        label: '3. trace_thread_or_motif',
        desc: 'Computes Ebbinghaus memory retention S(W) and scene appearances for threads.'
    },
    {
        id: 'query_lore_contract',
        label: '4. query_lore_contract',
        desc: 'Searches World Primer, Lore entries, Continuity Ledger, and Cast dossiers.'
    },
    {
        id: 'grep_manuscript',
        label: '5. grep_manuscript',
        desc: 'Exact/regex search across canonical XML <s id="..."> coordinates.'
    },
    {
        id: 'semantic_passage_search',
        label: '6. semantic_passage_search',
        desc: 'TF-IDF lexical similarity search across all drafted manuscript paragraphs.'
    },
    {
        id: 'read_scene_span',
        label: '7. read_scene_span',
        desc: 'Returns canonical XML <Scene> with <p> and <s> coordinates.'
    },
    {
        id: 'extract_dialogue_slice',
        label: '8. extract_dialogue_slice',
        desc: 'Extracts all dialogue attributed to a character + 8D voice drift D_self.'
    },
    {
        id: 'diff_intent_vs_naive_reader',
        label: '9. diff_intent_vs_naive_reader',
        desc: 'Compares authorial blueprint against Layer 0 Blind Reader 5-axis divergence.'
    },
    {
        id: 'run_prose_telemetry',
        label: '10. run_prose_telemetry',
        desc: 'Runs deterministic NLP telemetry (CV, Psychic Distance, Echoes, Slop) on a scene.'
    },
    {
        id: 'simulate_blast_radius',
        label: '11. simulate_blast_radius',
        desc: 'Computes downstream causal, epistemic, and thread blast radius of modifying a scene.'
    }
];
