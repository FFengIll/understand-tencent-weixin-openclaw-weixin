export const WEIXIN_ERROR_NOTICE_PREFIX = "weixin-error-";
export const WEIXIN_ERROR_NOTICE_SENDER = "openclaw-weixin:error-notice";
/** User-visible failure notices require an explicit channel opt-in. */
export function resolveErrorNoticesEnabled(cfg) {
    const section = cfg?.channels?.["openclaw-weixin"];
    return section?.errorNotices === true;
}
//# sourceMappingURL=error-notices.js.map