'use client';

export const RMBG_MODEL_ID = 'briaai/RMBG-1.4';
const DTYPE = 'fp16';

export type BgDevice = 'webgpu' | 'wasm';

export interface BgLoadProgress {
  percent: number;
  file?: string;
}

interface MaskImage {
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray;
  toCanvas?: () => HTMLCanvasElement;
}

interface SegmentationResult {
  mask?: MaskImage;
}

export interface BgRemoverInstance {
  device: BgDevice;
  segment: (image: string) => Promise<SegmentationResult[]>;
  dispose: () => void;
}

type Pipeline = ((image: string) => Promise<SegmentationResult[]>) & {
  dispose?: () => void;
};

let cachedRemover: BgRemoverInstance | null = null;
let loadingPromise: Promise<BgRemoverInstance> | null = null;

export async function getBgRemover(
  onProgress?: (progress: BgLoadProgress) => void
): Promise<BgRemoverInstance> {
  if (cachedRemover) return cachedRemover;
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    const { pipeline, env } = await import('@huggingface/transformers');
    env.allowLocalModels = false;
    env.useBrowserCache = false;

    const progress_callback = (event: {
      status?: string;
      progress?: number;
      file?: string;
    }) => {
      if (event.status === 'progress' && typeof event.progress === 'number') {
        onProgress?.({ percent: Math.round(event.progress), file: event.file });
      }
    };

    const build = async (device: BgDevice): Promise<Pipeline> =>
      (await pipeline('image-segmentation', RMBG_MODEL_ID, {
        device,
        dtype: DTYPE,
        progress_callback,
      })) as unknown as Pipeline;

    let device: BgDevice = 'webgpu';
    let pipe: Pipeline;
    try {
      if (typeof navigator === 'undefined' || !('gpu' in navigator)) {
        throw new Error('WebGPU unavailable');
      }
      pipe = await build('webgpu');
    } catch {
      device = 'wasm';
      pipe = await build('wasm');
    }

    const instance: BgRemoverInstance = {
      get device() {
        return device;
      },
      segment: async (image: string) => {
        try {
          return await pipe(image);
        } catch (error) {
          if (device === 'wasm') throw error;
          pipe.dispose?.();
          device = 'wasm';
          pipe = await build('wasm');
          return await pipe(image);
        }
      },
      dispose: () => {
        pipe.dispose?.();
        cachedRemover = null;
        loadingPromise = null;
      },
    };
    cachedRemover = instance;
    return instance;
  })().catch((err) => {
    loadingPromise = null;
    throw err;
  });

  return loadingPromise;
}

export function maskToCanvas(mask: MaskImage): HTMLCanvasElement {
  if (typeof mask.toCanvas === 'function') return mask.toCanvas();

  const canvas = document.createElement('canvas');
  canvas.width = mask.width;
  canvas.height = mask.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not acquire 2D canvas context');

  const image = ctx.createImageData(mask.width, mask.height);
  for (let i = 0; i < mask.data.length; i++) {
    const value = mask.data[i] ?? 0;
    image.data[i * 4] = value;
    image.data[i * 4 + 1] = value;
    image.data[i * 4 + 2] = value;
    image.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

export function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode source image'));
    img.src = src;
  });
}

export async function removeBackgroundRmbg(
  srcUrl: string,
  onProgress?: (progress: BgLoadProgress) => void
): Promise<{ blob: Blob; dataUrl: string; device: BgDevice }> {
  const remover = await getBgRemover(onProgress);
  const [sourceImg, results] = await Promise.all([
    loadHtmlImage(srcUrl),
    remover.segment(srcUrl),
  ]);

  const mask = results?.[0]?.mask;
  if (!mask) throw new Error('RMBG-1.4 returned no segmentation mask');

  const maskCanvas = maskToCanvas(mask);
  const width = sourceImg.naturalWidth;
  const height = sourceImg.naturalHeight;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not acquire 2D canvas context');

  ctx.drawImage(sourceImg, 0, 0);
  const imageData = ctx.getImageData(0, 0, width, height);

  const scaled = document.createElement('canvas');
  scaled.width = width;
  scaled.height = height;
  const scaledCtx = scaled.getContext('2d');
  if (!scaledCtx) throw new Error('Could not acquire scaled mask context');
  scaledCtx.drawImage(maskCanvas, 0, 0, width, height);
  const maskData = scaledCtx.getImageData(0, 0, width, height).data;

  for (let i = 0; i < imageData.data.length; i += 4) {
    imageData.data[i + 3] = maskData[i] ?? 0;
  }
  ctx.putImageData(imageData, 0, 0);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG export failed'))), 'image/png');
  });
  return { blob, dataUrl: canvas.toDataURL('image/png'), device: remover.device };
}
