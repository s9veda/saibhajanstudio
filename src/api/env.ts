export interface R2HTTPMetadataLike {
  contentType?: string;
  cacheControl?: string;
  contentDisposition?: string;
  contentEncoding?: string;
  contentLanguage?: string;
}

export interface R2RangeLike {
  offset?: number;
  length?: number;
  suffix?: number;
}

export interface R2ObjectLike {
  key: string;
  size: number;
  etag: string;
  httpEtag?: string;
  uploaded?: Date;
  httpMetadata?: R2HTTPMetadataLike;
  customMetadata?: Record<string, string>;
  range?: R2RangeLike;
}

export interface R2ObjectBodyLike extends R2ObjectLike {
  body: ReadableStream<Uint8Array>;
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface R2PutOptionsLike {
  httpMetadata?: R2HTTPMetadataLike;
  customMetadata?: Record<string, string>;
}

export interface R2ListOptionsLike {
  prefix?: string;
  limit?: number;
  cursor?: string;
}

export interface R2ListResultLike {
  objects: R2ObjectLike[];
  truncated: boolean;
  cursor?: string;
}

export interface R2BucketLike {
  put(
    key: string,
    value: ArrayBuffer | ArrayBufferView | ReadableStream<Uint8Array> | Blob | string,
    options?: R2PutOptionsLike,
  ): Promise<R2ObjectLike | null>;
  get(key: string, options?: { range?: R2RangeLike }): Promise<R2ObjectBodyLike | null>;
  head(key: string): Promise<R2ObjectLike | null>;
  delete(keys: string | string[]): Promise<void>;
  list(options?: R2ListOptionsLike): Promise<R2ListResultLike>;
}

export interface ExecutionContextLike {
  waitUntil?: (promise: Promise<unknown>) => void;
}

export interface Env {
  TURSO_DATABASE_URL: string;
  TURSO_AUTH_TOKEN: string;
  saibhajanstudio_media?: R2BucketLike;
  MEDIA_PUBLIC_BASE_URL?: string;
  ACCOUNT_CLEANUP_SECRET?: string;
  SAICOMMONS_API_URL?: string;
  SAICOMMONS_API_KEY?: string;
  EXPO_PUBLIC_SAICOMMONS_API_URL?: string;
  EXPO_PUBLIC_SAICOMMONS_API_KEY?: string;
}
