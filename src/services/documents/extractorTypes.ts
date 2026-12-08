/**
 * @module services/documents/extractorTypes
 * Shared input and progress types for the client-side document extraction pipelines.
 */
export interface ExtractionProgress {
    stage: string;
    message: string;
    page?: number;
    total?: number;
    current?: number;
}

export type ExtractionProgressCallback = (progress: ExtractionProgress) => void;

export interface ExtractableFileInput {
    name?: string;
    size?: number;
    type?: string;
    arrayBuffer?: () => Promise<ArrayBuffer>;
    text?: () => Promise<string>;
}
