import { openAttachmentBinary, storeAttachmentBinary } from '../../infrastructure/database/attachment-binary.js';

export function createChatAttachmentDatabaseStorage(prisma, staging) {
  let cleanupCursor;
  const write = (tx, attachmentId, upload) => storeAttachmentBinary(tx, 'chatAttachmentBinary', { attachmentId }, {
    size: upload.sizeBytes, sha256: upload.sha256, stagingPending: true,
    open: () => staging.openStagingReadStream(upload.stagingKey),
  });
  const open = (attachment) => openAttachmentBinary(
    prisma.chatAttachmentBinary, { attachmentId: attachment.id }, attachment.sizeBytes, attachment.sha256,
  );
  const exists = async (attachmentId) => Boolean(await prisma.chatAttachmentBinary.findUnique({
    where: { attachmentId }, select: { attachmentId: true },
  }));

  async function cleanup(messageId) {
    const entries = await prisma.chatAttachmentBinary.findMany({
      where: {
        stagingPending: true,
        ...(messageId ? { attachment: { messageId } } : cleanupCursor && { attachmentId: { gt: cleanupCursor } }),
      },
      take: 100, orderBy: { attachmentId: 'asc' },
      select: { attachment: { select: {
        id: true, sha256: true, sizeBytes: true, sourceUpload: { select: { stagingKey: true } },
      } } },
    });
    if (!messageId) cleanupCursor = entries.length === 100 ? entries.at(-1).attachment.id : undefined;
    for (const { attachment } of entries) {
      try {
        const verified = await open(attachment);
        await verified.close();
        await staging.removeTemporary(attachment.sourceUpload.stagingKey);
        await prisma.chatAttachmentBinary.update({
          where: { attachmentId: attachment.id }, data: { stagingPending: false }, select: { attachmentId: true },
        });
      } catch {
        console.error(JSON.stringify({ event: 'chat_attachment_staging_cleanup_failed', attachmentId: attachment.id }));
      }
    }
  }

  return { write, open, exists, cleanup };
}
