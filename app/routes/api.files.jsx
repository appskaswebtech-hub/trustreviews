import { authenticate } from "../shopify.server";
import { saveUpload, UploadError } from "../utils/uploads.server";

// Admin image upload (Customize page). Safe name, images only, size limit:
// see uploads.server.js.
export async function action({ request }) {
  await authenticate.admin(request);

  try {
    const formData = await request.formData();
    const file = formData.get("file");

    if (!file || typeof file === "string") {
      return Response.json({
        success: false,
        message: "No file uploaded",
      });
    }

    const saved = await saveUpload(file, { imagesOnly: true });
    return Response.json({ success: true, ...saved });
  } catch (error) {
    if (error instanceof UploadError) {
      return Response.json({ success: false, message: error.message });
    }
    console.error("[admin upload] failed:", error.message);
    return Response.json({
      success: false,
      message: "Image upload failed. Try again or paste an image URL.",
    });
  }
}

export default function ApiFiles() {
  return null;
}
