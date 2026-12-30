import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { ApiError } from "../utils/apiError.js";
import cloudinary from "../config/cloudinary.js";
import { env } from "../config/env.js";

// One bounded document per file. Keep binary data out of ticket lists and chat history.
const BlobFile = mongoose.model(
  "TicketFile",
  new mongoose.Schema({
    bytes: { type: Buffer, required: true },
    expires: { type: Date, expires: 0 },
  }),
);

function uploadImage(file) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        public_id: "pulsedesk-" + randomUUID(),
        resource_type: "image",
        type: "authenticated",
        timeout: 12000,
      },
      (error, result) => (error ? reject(error) : resolve(result)),
    );
    stream.on("error", reject);
    stream.end(file.buffer);
  });
}

export async function uploadFiles(files = []) {
  if (files.some((file) => !file.size)) throw new ApiError(400, "Remove empty files before uploading.");
  const { cloudName, apiKey, apiSecret } = env.cloudinary;
  return Promise.all(
    files.map(async (file) => {
      const meta = { originalName: file.originalname, size: file.size };
      if (cloudName && apiKey && apiSecret && /^image\/(png|jpeg|webp|gif)$/.test(file.mimetype)) {
        try {
          const image = await uploadImage(file);
          if (!image?.public_id) throw Error("Missing asset ID");
          return { ...meta, publicId: image.public_id, resourceType: "private-image" };
        } catch {
          console.warn("Image storage unavailable, using private database storage");
        }
      }
      try {
        const blob = await BlobFile.create({ bytes: file.buffer, expires: new Date(Date.now() + 3600000) });
        return { ...meta, publicId: blob.id, resourceType: "private-file" };
      } catch {
        throw new ApiError(503, "Could not store attachment. Retry or remove the file.");
      }
    }),
  );
}

export async function retainFiles(files) {
  const ids = files.filter((f) => f.resourceType === "private-file").map((f) => f.publicId);
  if (ids.length) await BlobFile.updateMany({ _id: { $in: ids } }, { $unset: { expires: 1 } });
}

export async function downloadFile(file, res) {
  let bytes;
  if (file.resourceType === "private-file") {
    bytes = (await BlobFile.findById(file.publicId))?.bytes;
  } else if (file.resourceType === "private-image") {
    const url = cloudinary.url(file.publicId, {
      type: "authenticated",
      resource_type: "image",
      secure: true,
      sign_url: true,
    });
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(15000), redirect: "error" });
      if (!response.ok) throw Error();
      bytes = Buffer.from(await response.arrayBuffer());
    } catch {
      throw new ApiError(502, "Image unavailable. Retry the download.");
    }
  }
  if (!bytes) throw new ApiError(404, "File unavailable");
  res
    .set("Cache-Control", "private, no-store")
    .attachment(file.originalName)
    .type("application/octet-stream")
    .send(bytes);
}
