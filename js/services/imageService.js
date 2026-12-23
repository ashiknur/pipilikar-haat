import {
  ref,
  uploadBytes,
  getDownloadURL,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-storage.js";
import { storage, isFirebaseConfigured } from "../config/firebase.js";

/**
 * Compresses a local image file on the client using HTML5 Canvas.
 * Keeps uploads crisp (max 960px) and lightweight (~45-95 KB) so they load fast
 * and work smoothly on free-tier hosting (Firebase Storage OR Firestore fallback).
 */
export function compressImageFile(file, { maxDim = 960, quality = 0.78 } = {}) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith("image/")) {
      reject(new Error("Please select a valid image file (JPG, PNG, WebP)."));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Unsupported or corrupted image file."));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);

        // Prefer WebP if supported, otherwise JPEG
        let dataUrl = canvas.toDataURL("image/webp", quality);
        let mime = "image/webp";
        if (!dataUrl.startsWith("data:image/webp")) {
          dataUrl = canvas.toDataURL("image/jpeg", quality);
          mime = "image/jpeg";
        }

        // If still large (>160KB base64), compress once more so multiple images safely fit Firestore
        if (dataUrl.length > 165000) {
          dataUrl = canvas.toDataURL("image/jpeg", 0.62);
          mime = "image/jpeg";
        }

        canvas.toBlob(
          (blob) => resolve({ dataUrl, blob, mime }),
          mime,
          quality
        );
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Uploads a local image file:
 * 1. Compresses it client-side.
 * 2. If Firebase Storage is configured & enabled, uploads to `products/{timestamp}_{name}` and returns its public download URL.
 * 3. If Firebase Storage is unavailable (e.g. Spark free plan without Storage bucket), gracefully returns the compact base64 data URL so uploads work with zero billing setup.
 */
export async function uploadProductImageFile(file) {
  const { dataUrl, blob, mime } = await compressImageFile(file);

  if (isFirebaseConfigured && storage && blob) {
    try {
      const ext = mime === "image/webp" ? "webp" : "jpg";
      const safeName = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const storageRef = ref(storage, `products/${safeName}`);
      await uploadBytes(storageRef, blob, { contentType: mime });
      const downloadUrl = await getDownloadURL(storageRef);
      return { url: downloadUrl, mode: "firebase_storage" };
    } catch (err) {
      console.warn("[ImageService] Firebase Storage unavailable, using compressed inline image:", err?.code || err?.message);
    }
  }

  return { url: dataUrl, mode: "inline_compressed" };
}
