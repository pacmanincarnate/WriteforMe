export interface TtsPipelineTier {
    id: string;
    label: string;
    shortLabel?: string;
    backend?: string;
    description?: string;
    [key: string]: unknown;
}
