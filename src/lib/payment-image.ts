const ACCEPTED = ["image/png", "image/jpeg", "image/webp"];
const MAX_CHARS = 1_200_000;

export const PAYMENT_IMAGE_ACCEPT = ACCEPTED.join(",");

function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("read failed"));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("decode failed"));
    image.src = src;
  });
}

/** Reads an image file and shrinks it so it fits the upload limit. */
export async function preparePaymentImage(file: File): Promise<string> {
  if (!ACCEPTED.includes(file.type) || file.size > 20 * 1024 * 1024) {
    throw new Error("unsupported image");
  }
  const original = await readDataUrl(file);
  const image = await loadImage(original);
  const longest = Math.max(image.naturalWidth, image.naturalHeight);
  if (original.length <= MAX_CHARS && longest <= 2000) return original;

  for (const [limit, quality] of [
    [1600, 0.85],
    [1280, 0.75],
    [1000, 0.65],
  ] as const) {
    const scale = Math.min(1, limit / longest);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) break;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const output = canvas.toDataURL("image/jpeg", quality);
    if (output.length <= MAX_CHARS) return output;
  }
  throw new Error("image too large");
}

export function formatMmk(amount: number) {
  return `${amount.toLocaleString("en-US")} MMK`;
}
