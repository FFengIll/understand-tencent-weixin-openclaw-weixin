import fs from "node:fs";
import path from "node:path";
import { logger } from "../util/logger.js";
import { generateId } from "../util/random.js";
import { MessageItemType } from "../api/types.js";
import { resolveStateDir } from "../storage/state-dir.js";
import { resolvePartialQuote } from "./partial-quote.js";
import { getQuoteStore } from "./quote-store.js";
// ---------------------------------------------------------------------------
// Context token store (in-process cache + disk persistence)
// ---------------------------------------------------------------------------
/**
 * contextToken is issued per-message by the Weixin getupdates API and must
 * be echoed verbatim in every outbound send. The in-memory map is the primary
 * lookup; a disk-backed file per account ensures tokens survive gateway restarts.
 */
const contextTokenStore = new Map();
function contextTokenKey(accountId, userId) {
    return `${accountId}:${userId}`;
}
// ---------------------------------------------------------------------------
// Disk persistence helpers
// ---------------------------------------------------------------------------
function resolveContextTokenFilePath(accountId) {
    return path.join(resolveStateDir(), "openclaw-weixin", "accounts", `${accountId}.context-tokens.json`);
}
/** Persist all context tokens for a given account to disk. */
function persistContextTokens(accountId) {
    const prefix = `${accountId}:`;
    const tokens = {};
    for (const [k, v] of contextTokenStore) {
        if (k.startsWith(prefix)) {
            tokens[k.slice(prefix.length)] = v;
        }
    }
    const filePath = resolveContextTokenFilePath(accountId);
    try {
        const dir = path.dirname(filePath);
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(filePath, JSON.stringify(tokens, null, 0), "utf-8");
    }
    catch (err) {
        logger.warn(`persistContextTokens: failed to write ${filePath}: ${String(err)}`);
    }
}
/**
 * Restore persisted context tokens for an account into the in-memory map.
 * Called once during gateway startAccount to survive restarts.
 */
export function restoreContextTokens(accountId) {
    const filePath = resolveContextTokenFilePath(accountId);
    try {
        if (!fs.existsSync(filePath))
            return;
        const raw = fs.readFileSync(filePath, "utf-8");
        const tokens = JSON.parse(raw);
        let count = 0;
        for (const [userId, token] of Object.entries(tokens)) {
            if (typeof token === "string" && token) {
                contextTokenStore.set(contextTokenKey(accountId, userId), token);
                count++;
            }
        }
        logger.info(`restoreContextTokens: restored ${count} tokens for account=${accountId}`);
    }
    catch (err) {
        logger.warn(`restoreContextTokens: failed to read ${filePath}: ${String(err)}`);
    }
}
/** Remove all context tokens for a given account (memory + disk). */
export function clearContextTokensForAccount(accountId) {
    const prefix = `${accountId}:`;
    for (const k of [...contextTokenStore.keys()]) {
        if (k.startsWith(prefix)) {
            contextTokenStore.delete(k);
        }
    }
    const filePath = resolveContextTokenFilePath(accountId);
    try {
        if (fs.existsSync(filePath))
            fs.unlinkSync(filePath);
    }
    catch (err) {
        logger.warn(`clearContextTokensForAccount: failed to remove ${filePath}: ${String(err)}`);
    }
    logger.info(`clearContextTokensForAccount: cleared tokens for account=${accountId}`);
}
/** Store a context token for a given account+user pair (memory + disk). */
export function setContextToken(accountId, userId, token) {
    const k = contextTokenKey(accountId, userId);
    logger.debug(`setContextToken: key=${k}`);
    contextTokenStore.set(k, token);
    persistContextTokens(accountId);
}
/** Retrieve the cached context token for a given account+user pair. */
export function getContextToken(accountId, userId) {
    const k = contextTokenKey(accountId, userId);
    const val = contextTokenStore.get(k);
    logger.debug(`getContextToken: key=${k} found=${val !== undefined} storeSize=${contextTokenStore.size}`);
    return val;
}
/**
 * Find all accountIds that have an active contextToken for the given userId.
 * Used to infer the sending bot account from the recipient address when
 * accountId is not explicitly provided (e.g. cron delivery).
 *
 * Returns all matching accountIds (not just the first) so the caller can
 * detect ambiguity when multiple accounts have sessions with the same user.
 */
export function findAccountIdsByContextToken(accountIds, userId) {
    return accountIds.filter((id) => contextTokenStore.has(contextTokenKey(id, userId)));
}
// ---------------------------------------------------------------------------
// Message ID generation
// ---------------------------------------------------------------------------
function generateMessageSid() {
    return generateId("openclaw-weixin");
}
/** Returns true if the message item is a media type (image, video, file, or voice). */
export function isMediaItem(item) {
    return (item.type === MessageItemType.IMAGE ||
        item.type === MessageItemType.VIDEO ||
        item.type === MessageItemType.FILE ||
        item.type === MessageItemType.VOICE);
}
export function getMediaLabel(type) {
    switch (type) {
        case MessageItemType.IMAGE:
            return "[图片]";
        case MessageItemType.VIDEO:
            return "[视频]";
        case MessageItemType.FILE:
            return "[文件]";
        case MessageItemType.VOICE:
            return "[语音]";
        default:
            return "";
    }
}
export function getWeixinMessageId(msg) {
    const topLevel = msg.message_id?.trim();
    if (topLevel)
        return topLevel;
    for (const item of msg.item_list ?? []) {
        const itemId = item.msg_id?.trim();
        if (itemId)
            return itemId;
    }
    return undefined;
}
function bodyFromItemList(itemList) {
    if (!itemList?.length)
        return "";
    for (const item of itemList) {
        if (item.type === MessageItemType.TEXT && item.text_item?.text != null) {
            return String(item.text_item.text);
        }
        // 语音转文字：如果语音消息有 text 字段，直接使用文字内容
        if (item.type === MessageItemType.VOICE && item.voice_item?.text) {
            return item.voice_item.text;
        }
        if (isMediaItem(item))
            return getMediaLabel(item.type);
    }
    return "";
}
/**
 * Convert a WeixinMessage from getUpdates to the inbound MsgContext for the core pipeline.
 * Media: only pass MediaPath (local file, after CDN download + decrypt).
 * We never pass MediaUrl — the upstream CDN URL is encrypted/auth-only.
 * Additional attachments are appended in their original item order below.
 */
export function weixinMessageToMsgContext(msg, accountId, opts) {
    const from_user_id = msg.from_user_id ?? "";
    const ctx = {
        Body: bodyFromItemList(msg.item_list),
        From: from_user_id,
        To: from_user_id,
        AccountId: accountId,
        OriginatingChannel: "openclaw-weixin",
        OriginatingTo: from_user_id,
        MessageSid: generateMessageSid(),
        Timestamp: msg.create_time_ms,
        Provider: "openclaw-weixin",
        ChatType: "direct",
    };
    if (msg.context_token) {
        ctx.context_token = msg.context_token;
    }
    const providerMessageId = getWeixinMessageId(msg);
    if (providerMessageId)
        ctx.MessageSidFull = providerMessageId;
    if (opts?.decryptedPicPath) {
        ctx.MediaPath = opts.decryptedPicPath;
        ctx.MediaType = "image/*";
    }
    else if (opts?.decryptedVideoPath) {
        ctx.MediaPath = opts.decryptedVideoPath;
        ctx.MediaType = "video/mp4";
    }
    else if (opts?.decryptedFilePath) {
        ctx.MediaPath = opts.decryptedFilePath;
        ctx.MediaType = opts.fileMediaType ?? "application/octet-stream";
    }
    else if (opts?.decryptedVoicePath) {
        ctx.MediaPath = opts.decryptedVoicePath;
        ctx.MediaType = opts.voiceMediaType ?? "audio/wav";
    }
    if (opts?.referencedMedia && ctx.MediaPath) {
        ctx.MediaPaths = [ctx.MediaPath];
        ctx.MediaTypes = [ctx.MediaType ?? "application/octet-stream"];
        delete ctx.MediaPath;
        delete ctx.MediaType;
    }
    applyInlineQuoteContext(ctx, msg);
    return ctx;
}
export function downloadableMediaItems(msg) {
    const hasMedia = (m) => Boolean(m?.encrypt_query_param || m?.full_url);
    return (msg.item_list?.filter((i) => (i.type === MessageItemType.IMAGE && hasMedia(i.image_item?.media)) ||
        (i.type === MessageItemType.VIDEO && hasMedia(i.video_item?.media)) ||
        (i.type === MessageItemType.FILE && hasMedia(i.file_item?.media)) ||
        (i.type === MessageItemType.VOICE && hasMedia(i.voice_item?.media) && !i.voice_item?.text)) ?? []);
}
/** Describe the one file produced by downloading an item, without changing its order. */
export function downloadedMediaEntry(item, media) {
    const mediaPath = media.decryptedPicPath ??
        media.decryptedVideoPath ??
        media.decryptedFilePath ??
        media.decryptedVoicePath;
    if (!mediaPath)
        return undefined;
    const contentType = media.decryptedPicPath
        ? "image/*"
        : media.decryptedVideoPath
            ? "video/mp4"
            : media.decryptedFilePath
                ? (media.fileMediaType ?? "application/octet-stream")
                : (media.voiceMediaType ?? "audio/wav");
    return {
        path: mediaPath,
        contentType,
        ...(item.file_item?.file_name ? { fileName: item.file_item.file_name } : {}),
    };
}
/**
 * Attach every downloadable media item besides `mainMediaItem` (already set as MediaPath).
 * Only relevant for batched messages carrying several attachments; a no-op otherwise.
 * Converts the context to MediaPaths/MediaTypes plus ordered `media` facts so file names survive.
 */
export async function attachAdditionalMedia(ctx, msg, mainMediaItem, download) {
    const items = downloadableMediaItems(msg);
    if (ctx.media || !ctx.MediaPath || items.length < 2 || !items.includes(mainMediaItem))
        return;
    const entries = [
        {
            path: ctx.MediaPath,
            contentType: ctx.MediaType ?? "application/octet-stream",
            fileName: mainMediaItem.file_item?.file_name,
        },
    ];
    for (const item of items) {
        if (item === mainMediaItem)
            continue;
        const downloaded = await download(item);
        if (downloaded.decryptedPicPath) {
            entries.push({ path: downloaded.decryptedPicPath, contentType: "image/*" });
        }
        else if (downloaded.decryptedVideoPath) {
            entries.push({ path: downloaded.decryptedVideoPath, contentType: "video/mp4" });
        }
        else if (downloaded.decryptedFilePath) {
            entries.push({
                path: downloaded.decryptedFilePath,
                contentType: downloaded.fileMediaType ?? "application/octet-stream",
                fileName: item.file_item?.file_name,
            });
        }
        else if (downloaded.decryptedVoicePath) {
            entries.push({
                path: downloaded.decryptedVoicePath,
                contentType: downloaded.voiceMediaType ?? "audio/wav",
            });
        }
    }
    ctx.MediaPaths = entries.map((e) => e.path);
    ctx.MediaTypes = entries.map((e) => e.contentType);
    ctx.media = entries.map((e) => ({
        path: e.path,
        contentType: e.contentType,
        ...(e.fileName ? { fileName: e.fileName } : {}),
    }));
    delete ctx.MediaPath;
    delete ctx.MediaType;
    logger.info(`inbound batching: ${entries.length}/${items.length} media attached`);
}
function findReferenceItem(msg) {
    return msg.item_list?.find((item) => item.ref_msg);
}
export function inlineQuoteBody(item) {
    const ref = item.ref_msg;
    if (!ref)
        return undefined;
    const parts = [];
    if (ref.title?.trim())
        parts.push(ref.title.trim());
    if (ref.message_item) {
        const body = bodyFromItemList([ref.message_item]);
        if (body)
            parts.push(body);
    }
    return parts.length ? parts.join(" | ") : undefined;
}
function applyInlineQuoteContext(ctx, msg) {
    const item = findReferenceItem(msg);
    if (!item?.ref_msg)
        return;
    const replyToId = item.ref_msg.svr_id?.trim() || item.ref_msg.message_item?.msg_id?.trim();
    const body = inlineQuoteBody(item);
    ctx.ReplyToIsQuote = true;
    if (replyToId)
        ctx.ReplyToId = replyToId;
    if (body)
        ctx.ReplyToBody = body;
}
function expiredMediaLabel(mime, name) {
    const kind = mime?.startsWith("image/")
        ? "图片"
        : mime?.startsWith("video/")
            ? "视频"
            : mime?.startsWith("audio/")
                ? "语音"
                : "附件";
    return name ? `[引用的${kind}已过期: ${name}]` : `[引用的${kind}已过期]`;
}
/** Resolve stored quotes after authorization; return whether cached media was attached. */
export function resolveStoredQuoteContext(ctx, msg, accountId, store = getQuoteStore()) {
    const item = findReferenceItem(msg);
    const ref = item?.ref_msg;
    const referenceId = ref?.svr_id?.trim() || ref?.message_item?.msg_id?.trim();
    if (!item || !ref || !referenceId)
        return false;
    ctx.ReplyToId = referenceId;
    ctx.ReplyToIsQuote = true;
    const hasInlineBody = Boolean(ctx.ReplyToBody && inlineQuoteBody(item));
    // Inline media metadata supplies a label, but its bytes can still come from storage.
    if (hasInlineBody && (!ref.message_item || !isMediaItem(ref.message_item)))
        return false;
    const record = store?.find(accountId, ctx.From, referenceId);
    if (!record) {
        if (!ctx.ReplyToBody)
            ctx.ReplyToBody = "[引用消息内容未缓存]";
        return false;
    }
    if (!hasInlineBody) {
        ctx.ReplyToBody = record.body || expiredMediaLabel(record.mediaMime, record.mediaName);
        if (ref.partial_text && record.body) {
            const partial = resolvePartialQuote(record.body, ref.partial_text);
            if (!partial.fallback && partial.resolved)
                ctx.ReplyToQuoteText = partial.resolved;
        }
    }
    const attachments = record.media ?? [record];
    const available = attachments.filter((item) => item.mediaPath && fs.existsSync(item.mediaPath));
    const expired = attachments.filter((item) => (!item.mediaPath || !fs.existsSync(item.mediaPath)) &&
        (item.mediaMime || item.mediaName || item.mediaPath));
    if (expired.length) {
        const labels = expired
            .map((item) => expiredMediaLabel(item.mediaMime, item.mediaName))
            .join("\n");
        ctx.ReplyToBody = available.length || hasInlineBody ? `${ctx.ReplyToBody}\n${labels}` : labels;
    }
    if (!available.length) {
        return false;
    }
    const currentPaths = ctx.MediaPaths ?? (ctx.MediaPath ? [ctx.MediaPath] : []);
    const currentTypes = ctx.MediaTypes ?? (ctx.MediaPath ? [ctx.MediaType ?? "application/octet-stream"] : []);
    ctx.media = [
        ...(ctx.media ??
            currentPaths.map((mediaPath, index) => ({
                path: mediaPath,
                contentType: currentTypes[index] ?? "application/octet-stream",
            }))),
        ...available.map((item) => ({
            path: item.mediaPath,
            contentType: item.mediaMime ?? "application/octet-stream",
            ...(item.mediaName ? { fileName: item.mediaName } : {}),
            messageId: referenceId,
        })),
    ];
    ctx.MediaPaths = ctx.media.map((item) => item.path);
    ctx.MediaTypes = ctx.media.map((item) => item.contentType);
    delete ctx.MediaPath;
    delete ctx.MediaType;
    ctx.ChannelPromptContext = [
        ...(ctx.ChannelPromptContext ?? []),
        ...available.map((item) => [
            "Quoted attachment tool access:",
            JSON.stringify({
                message_id: referenceId,
                original_filename: item.mediaName ?? path.basename(item.mediaPath),
                managed_source_path: item.mediaPath,
                workspace_directory: "media/inbound/",
            }),
            "The attachment is staged into the agent workspace under media/inbound/. " +
                "If automatic extraction fails and the user asks about its contents, use the available " +
                "file/PDF tools to locate it by original_filename and read it.",
        ].join("\n")),
    ];
    return true;
}
/** Extract the context_token from an inbound WeixinMsgContext. */
export function getContextTokenFromMsgContext(ctx) {
    return ctx.context_token;
}
//# sourceMappingURL=inbound.js.map