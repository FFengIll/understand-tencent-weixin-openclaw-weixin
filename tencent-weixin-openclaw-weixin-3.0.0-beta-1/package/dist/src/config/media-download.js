export const DEFAULT_MEDIA_DOWNLOAD_IDLE_TIMEOUT_MS = 30_000;
export const MAX_DOWNLOAD_TIMEOUT_MS = 2_147_483_647;
/** Zero disables the total deadline; inactivity remains bounded. */
export function resolveMediaDownloadPolicy(cfg) {
    const section = cfg.channels?.["openclaw-weixin"];
    return {
        timeoutMs: section?.mediaDownload?.timeoutMs ?? 0,
        idleTimeoutMs: section?.mediaDownload?.idleTimeoutMs ?? DEFAULT_MEDIA_DOWNLOAD_IDLE_TIMEOUT_MS,
    };
}
//# sourceMappingURL=media-download.js.map