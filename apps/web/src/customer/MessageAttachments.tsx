import type { EnvironmentId } from "@t3tools/contracts";

import { useAssetUrls } from "../assets/assetUrls";
import { AttachmentImage } from "../components/media/AttachmentImage";
import { selectMessageImageResources } from "../session-logic";
import { isFileAttachment, isImageAttachment, type ChatAttachment } from "../types";

/** The pictures and files a customer sent with a message, inside its bubble. */
export function MessageAttachments(props: {
  environmentId: EnvironmentId;
  attachments: ReadonlyArray<ChatAttachment>;
}) {
  const resources = selectMessageImageResources(props.attachments);
  const urls = useAssetUrls(props.environmentId, resources);
  const urlById = new Map(resources.map((resource, index) => [resource.attachmentId, urls[index]]));
  const images = props.attachments.filter(isImageAttachment);
  const files = props.attachments.filter(isFileAttachment);
  return (
    <div className="flex flex-col gap-1.5">
      {images.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {images.map((image) => {
            const src = urlById.get(image.id) ?? image.previewUrl;
            return src ? (
              <AttachmentImage
                key={image.id}
                src={src}
                name={image.name}
                mimeType={image.mimeType}
                alt={image.name}
                className="max-h-40 max-w-full rounded-lg object-cover"
              />
            ) : (
              <span key={image.id} className="h-20 w-28 animate-pulse rounded-lg bg-white/15" />
            );
          })}
        </div>
      ) : null}
      {files.map((file) => (
        <span key={file.id} className="truncate rounded-md bg-white/15 px-2 py-1 text-xs">
          {file.name}
        </span>
      ))}
    </div>
  );
}
