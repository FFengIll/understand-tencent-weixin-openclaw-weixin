export async function resolveWeixinInboundAuthorization(params) {
    const shouldComputeCommand = params.commands.shouldComputeCommandAuthorized(params.rawBody, params.config);
    const ownerId = params.ownerId?.trim();
    const ownerMatches = Boolean(ownerId && params.senderId === ownerId);
    const senderAllowed = !ownerId || ownerMatches;
    return {
        senderAllowed,
        commandAuthorized: shouldComputeCommand ? ownerMatches : undefined,
    };
}
//# sourceMappingURL=authorization.js.map