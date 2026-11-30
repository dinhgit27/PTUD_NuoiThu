import * as ort from 'onnxruntime-web';
import { formatAddressing, getActiveAddressing } from '../utils/petAddressing';

export type EmotionType =
  | 'Surprise'
  | 'Fear'
  | 'Disgust'
  | 'Happiness'
  | 'Sadness'
  | 'Anger'
  | 'Neutral';

export interface EmotionScanResult {
  emotion: EmotionType;
  confidence: number;
  probabilities: Record<EmotionType, number>;
  timestamp: number;
  labelVi: string;
  emoji: string;
  speechText: string;
  reactionState: 'HAPPY' | 'DRINKING' | 'PETTING' | 'WAVING' | 'IDLE';
}

export const EMOTION_META: Record<
  EmotionType,
  {
    vi: string;
    emoji: string;
    reactionTemplate: string;
    reactionState: 'HAPPY' | 'DRINKING' | 'PETTING' | 'WAVING' | 'IDLE';
  }
> = {
  Happiness: {
    vi: 'Vui vẻ',
    emoji: '😊',
    reactionTemplate: '{Call} cười tươi làm {self} cũng vui lây nè! Tiếp tục năng lượng tích cực này nhé! 🌟',
    reactionState: 'HAPPY'
  },
  Anger: {
    vi: 'Căng thẳng / Cau mày',
    emoji: '😠',
    reactionTemplate: '{Call} đang gặp bài toán khó hay căng thẳng đúng không ạ? Cùng {self} uống ngụm nước nghỉ mắt 1 phút nhé! 💧',
    reactionState: 'DRINKING'
  },
  Sadness: {
    vi: 'Mệt mỏi / Buồn bã',
    emoji: '🥺',
    reactionTemplate: '{Self} thấy {call} có vẻ hơi mệt rồi đó... Hãy vươn vai thư giãn hoặc xoa đầu {self} một chút nhé! 🥰',
    reactionState: 'PETTING'
  },
  Surprise: {
    vi: 'Bất ngờ',
    emoji: '😲',
    reactionTemplate: 'Có phát hiện gì bất ngờ thế ạ {call}? {Self} luôn ở đây đồng hành cùng {call} nè! 👋',
    reactionState: 'WAVING'
  },
  Fear: {
    vi: 'Lo âu / Áp lực',
    emoji: '😨',
    reactionTemplate: 'Đừng lo lắng quá nhé {call}, từng bước một rồi mọi chuyện sẽ đâu vào đấy thôi! 💖',
    reactionState: 'HAPPY'
  },
  Disgust: {
    vi: 'Khó chịu / Bực bội',
    emoji: '😣',
    reactionTemplate: 'Nếu công việc đang gây bực bội, {call} tạm dừng tay hít thở sâu 2 phút cùng {self} nha! 🍃',
    reactionState: 'IDLE'
  },
  Neutral: {
    vi: 'Tập trung / Điềm tĩnh',
    emoji: '😐',
    reactionTemplate: '{Self} đứng ngoan trật tự để {call} tập trung làm việc đạt năng suất cao nhất nhé! 💻',
    reactionState: 'IDLE'
  }
};

const EMOTION_ORDER: EmotionType[] = [
  'Surprise',
  'Fear',
  'Disgust',
  'Happiness',
  'Sadness',
  'Anger',
  'Neutral'
];

const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];
const MODEL_SIZE = 224;

let sessionPromise: Promise<ort.InferenceSession> | null = null;
let isScanningNow = false;

// Configure WASM paths (use local offline copy with CDN fallback)
try {
  ort.env.wasm.wasmPaths = '/onnx/';
} catch {
  ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.21.0/dist/';
}

export async function getEmotionSession(): Promise<ort.InferenceSession> {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      try {
        return await ort.InferenceSession.create('/models/emotion_rafdb.onnx', {
          executionProviders: ['wasm'],
          graphOptimizationLevel: 'all'
        });
      } catch (err) {
        console.warn('Failed to load local ONNX, trying relative path fallback:', err);
        return await ort.InferenceSession.create('./models/emotion_rafdb.onnx', {
          executionProviders: ['wasm']
        });
      }
    })();
  }
  return sessionPromise;
}

function softmax(arr: Float32Array | number[]): number[] {
  let max = -Infinity;
  for (let i = 0; i < arr.length; i++) {
    if (arr[i] > max) max = arr[i];
  }
  let sum = 0;
  const exps = new Array(arr.length);
  for (let i = 0; i < arr.length; i++) {
    exps[i] = Math.exp(arr[i] - max);
    sum += exps[i];
  }
  return exps.map(v => v / (sum || 1));
}

interface CropBox {
  cropX: number;
  cropY: number;
  cropSize: number;
  isValidFrame: boolean;
}

/**
 * Fallback Face Locator using YCbCr skin-tone chrominance clustering + center-weighted facial feature density.
 * Ensures tight face cropping matching RAF-DB aligned training images even when window.FaceDetector is unavailable,
 * and rejects covered/blacked-out webcam frames.
 */
function estimateFaceCropBox(
  video: HTMLVideoElement,
  probeCtx: CanvasRenderingContext2D,
  probeW: number,
  probeH: number,
  vw: number,
  vh: number
): CropBox {
  probeCtx.drawImage(video, 0, 0, probeW, probeH);
  const { data } = probeCtx.getImageData(0, 0, probeW, probeH);
  const total = probeW * probeH;

  let lumaSum = 0;
  let lumaSqSum = 0;

  let weightSum = 0;
  let weightedX = 0;
  let weightedY = 0;
  const skinPoints: { x: number; y: number; w: number }[] = [];

  for (let y = 0; y < probeH; y++) {
    // Vertical prior: faces typically sit in [10%..82%] height
    const ny = y / probeH;
    const vyWeight = ny >= 0.08 && ny <= 0.85 ? 1.0 - Math.abs(ny - 0.44) * 0.85 : 0.15;

    for (let x = 0; x < probeW; x++) {
      const idx = (y * probeW + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      const yLuma = 0.299 * r + 0.587 * g + 0.114 * b;
      lumaSum += yLuma;
      lumaSqSum += yLuma * yLuma;

      // YCbCr conversion for human skin chrominance detection
      const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;

      const isSkin =
        yLuma > 35 &&
        yLuma < 242 &&
        cb >= 75 &&
        cb <= 129 &&
        cr >= 131 &&
        cr <= 176 &&
        r > g * 0.92 &&
        r > b * 1.05;

      if (isSkin) {
        const nx = x / probeW;
        const vxWeight = nx >= 0.12 && nx <= 0.88 ? 1.0 - Math.abs(nx - 0.5) * 0.9 : 0.15;
        const w = vyWeight * vxWeight;
        weightSum += w;
        weightedX += x * w;
        weightedY += y * w;
        skinPoints.push({ x, y, w });
      }
    }
  }

  const meanLuma = lumaSum / total;
  const varianceLuma = Math.max(0, lumaSqSum / total - meanLuma * meanLuma);
  const stdLuma = Math.sqrt(varianceLuma);

  // Reject completely dark, covered, or blank uniform frames
  if (meanLuma < 10 || stdLuma < 4.5) {
    return { cropX: 0, cropY: 0, cropSize: Math.min(vw, vh), isValidFrame: false };
  }

  const scaleX = vw / probeW;
  const scaleY = vh / probeH;

  // If we found a clear skin-tone cluster (at least 2.2% of probe pixels)
  if (skinPoints.length >= total * 0.022 && weightSum > 0) {
    const cx = weightedX / weightSum;
    const cy = weightedY / weightSum;

    let devX = 0;
    let devY = 0;
    for (const pt of skinPoints) {
      devX += Math.abs(pt.x - cx) * pt.w;
      devY += Math.abs(pt.y - cy) * pt.w;
    }
    const madX = devX / weightSum;
    const madY = devY / weightSum;

    // Estimate tight face box width/height in original video coordinates (+14% padding matching RAF-DB)
    const estimatedFaceW = Math.max(madX * 3.4 * scaleX, Math.min(vw, vh) * 0.34);
    const estimatedFaceH = Math.max(madY * 3.6 * scaleY, Math.min(vw, vh) * 0.36);
    const rawSize = Math.max(estimatedFaceW, estimatedFaceH) * 1.14;
    const cropSize = Math.round(
      Math.max(Math.min(vw, vh) * 0.36, Math.min(Math.min(vw, vh) * 0.78, rawSize))
    );

    const centerRealX = cx * scaleX;
    const centerRealY = cy * scaleY;

    const cropX = Math.max(0, Math.min(vw - cropSize, Math.round(centerRealX - cropSize / 2)));
    const cropY = Math.max(0, Math.min(vh - cropSize, Math.round(centerRealY - cropSize * 0.48)));

    return { cropX, cropY, cropSize, isValidFrame: true };
  }

  // Tight upper-center portrait crop if lighting shifts skin chrominance
  const cropSize = Math.round(Math.min(vw, vh) * 0.58);
  const cropX = Math.round((vw - cropSize) / 2);
  const cropY = Math.round(vh * 0.14);
  return { cropX, cropY, cropSize, isValidFrame: true };
}

/**
 * Perform a burst scan: turn on camera -> capture 4 frames with tight face crop -> turn OFF camera immediately.
 */
export async function burstScanEmotion(options?: {
  maxWaitMs?: number;
  sampleFrames?: number;
}): Promise<EmotionScanResult | null> {
  if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return null;
  }
  if (isScanningNow) {
    return null;
  }

  isScanningNow = true;
  let stream: MediaStream | null = null;
  const maxWait = options?.maxWaitMs ?? 3500;
  const targetSamples = options?.sampleFrames ?? 4;

  try {
    const session = await getEmotionSession();

    // 1. Request camera
    stream = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: 640 },
        height: { ideal: 480 },
        facingMode: 'user'
      },
      audio: false
    });

    const video = document.createElement('video');
    video.playsInline = true;
    video.muted = true;
    video.srcObject = stream;

    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error('Video stream metadata error'));
      setTimeout(() => reject(new Error('Webcam metadata timeout')), 2500);
    });

    await video.play();

    // 2. Allow camera sensor 400ms to auto-adjust exposure & white balance
    await new Promise(r => setTimeout(r, 400));

    const canvas = document.createElement('canvas');
    canvas.width = MODEL_SIZE;
    canvas.height = MODEL_SIZE;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    const probeW = 160;
    const probeH = 120;
    const probeCanvas = document.createElement('canvas');
    probeCanvas.width = probeW;
    probeCanvas.height = probeH;
    const probeCtx = probeCanvas.getContext('2d', { willReadFrequently: true });
    if (!probeCtx) return null;

    const collectedProbs: number[][] = [];
    const startTime = Date.now();

    // Detect Face if window.FaceDetector is available in Chromium / Electron
    const hasNativeDetector = typeof (window as unknown as { FaceDetector?: unknown }).FaceDetector !== 'undefined';
    const detector = hasNativeDetector
      ? new (window as unknown as { FaceDetector: new (opts: { fastMode: boolean; maxDetectedFaces: number }) => { detect: (v: HTMLVideoElement) => Promise<Array<{ boundingBox: { x: number; y: number; width: number; height: number } }>> } }).FaceDetector({
          fastMode: true,
          maxDetectedFaces: 1
        })
      : null;

    while (Date.now() - startTime < maxWait && collectedProbs.length < targetSamples) {
      const vw = video.videoWidth || 640;
      const vh = video.videoHeight || 480;

      let cropX = 0;
      let cropY = 0;
      let cropSize = Math.min(vw, vh);
      let usedFaceBox = false;
      let isValidFrame = true;

      if (detector) {
        try {
          const faces = await detector.detect(video);
          if (faces && faces.length > 0) {
            const box = faces[0].boundingBox;
            const pad = Math.round(box.width * 0.14);
            cropSize = Math.min(Math.min(vw, vh), Math.max(box.width, box.height) + pad * 2);
            cropX = Math.max(0, Math.min(vw - cropSize, Math.round(box.x - pad)));
            cropY = Math.max(0, Math.min(vh - cropSize, Math.round(box.y - pad)));
            usedFaceBox = true;
          }
        } catch {
          // Fallback to YCbCr adaptive face crop below
        }
      }

      if (!usedFaceBox) {
        const estimated = estimateFaceCropBox(video, probeCtx, probeW, probeH, vw, vh);
        cropX = estimated.cropX;
        cropY = estimated.cropY;
        cropSize = estimated.cropSize;
        isValidFrame = estimated.isValidFrame;
      }

      if (!isValidFrame) {
        await new Promise(r => setTimeout(r, 110));
        continue;
      }

      ctx.clearRect(0, 0, MODEL_SIZE, MODEL_SIZE);
      ctx.drawImage(video, cropX, cropY, cropSize, cropSize, 0, 0, MODEL_SIZE, MODEL_SIZE);

      const imgData = ctx.getImageData(0, 0, MODEL_SIZE, MODEL_SIZE);
      const { data } = imgData;

      // Adaptive Dynamic Range Normalization (Auto-Levels for dim/backlit webcams)
      const totalPixels = MODEL_SIZE * MODEL_SIZE;
      let minLuma = 255;
      let maxLuma = 0;
      for (let i = 0; i < totalPixels; i += 4) {
        const luma = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
        if (luma < minLuma) minLuma = luma;
        if (luma > maxLuma) maxLuma = luma;
      }
      const dynamicRange = maxLuma - minLuma;
      const needsContrastStretch = dynamicRange > 20 && dynamicRange < 175;
      const scale = needsContrastStretch ? 255.0 / dynamicRange : 1.0;
      const offset = needsContrastStretch ? minLuma : 0;

      // Convert RGBA -> Float32 planar tensor [1, 3, 224, 224] with ImageNet normalization
      const tensorData = new Float32Array(3 * totalPixels);

      for (let i = 0; i < totalPixels; i++) {
        const rawR = data[i * 4];
        const rawG = data[i * 4 + 1];
        const rawB = data[i * 4 + 2];

        const r = Math.min(255, Math.max(0, (rawR - offset) * scale)) / 255.0;
        const g = Math.min(255, Math.max(0, (rawG - offset) * scale)) / 255.0;
        const b = Math.min(255, Math.max(0, (rawB - offset) * scale)) / 255.0;

        tensorData[i] = (r - MEAN[0]) / STD[0];
        tensorData[totalPixels + i] = (g - MEAN[1]) / STD[1];
        tensorData[2 * totalPixels + i] = (b - MEAN[2]) / STD[2];
      }

      const inputTensor = new ort.Tensor('float32', tensorData, [1, 3, MODEL_SIZE, MODEL_SIZE]);
      const results = await session.run({ input: inputTensor });
      const logits = results.logits?.data as Float32Array;

      if (logits && logits.length >= 7) {
        collectedProbs.push(softmax(logits));
      }

      await new Promise(r => setTimeout(r, 110));
    }

    if (collectedProbs.length === 0) {
      return null;
    }

    // Average probabilities across sampled frames
    const avgProbs = new Array(7).fill(0);
    for (const p of collectedProbs) {
      for (let i = 0; i < 7; i++) {
        avgProbs[i] += p[i];
      }
    }
    for (let i = 0; i < 7; i++) {
      avgProbs[i] /= collectedProbs.length;
    }

    let bestIdx = 0;
    let maxProb = -1;
    for (let i = 0; i < 7; i++) {
      if (avgProbs[i] > maxProb) {
        maxProb = avgProbs[i];
        bestIdx = i;
      }
    }

    const emotion = EMOTION_ORDER[bestIdx];
    const meta = EMOTION_META[emotion];
    const addressing = getActiveAddressing();
    const speechText = formatAddressing(meta.reactionTemplate, addressing.callName, addressing.selfName);

    const probMap = {} as Record<EmotionType, number>;
    EMOTION_ORDER.forEach((name, idx) => {
      probMap[name] = Math.round(avgProbs[idx] * 100);
    });

    const scanResult: EmotionScanResult = {
      emotion,
      confidence: Math.round(maxProb * 100),
      probabilities: probMap,
      timestamp: Date.now(),
      labelVi: meta.vi,
      emoji: meta.emoji,
      speechText,
      reactionState: meta.reactionState
    };

    saveLastMoodResult(scanResult);
    return scanResult;
  } catch (err) {
    console.warn('Emotion burst scan error (camera unavailable or blocked):', err);
    return null;
  } finally {
    // 3. CRITICAL: Guarantee camera hardware is completely shut down immediately
    if (stream) {
      stream.getTracks().forEach(track => {
        try {
          track.stop();
        } catch {}
      });
    }
    isScanningNow = false;
  }
}

const MOOD_STORAGE_KEY = 'officepet_last_mood';
const MOOD_HISTORY_KEY = 'officepet_mood_history';

export function getLastMoodResult(): EmotionScanResult | null {
  try {
    const raw = localStorage.getItem(MOOD_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function getMoodHistory(): EmotionScanResult[] {
  try {
    const raw = localStorage.getItem(MOOD_HISTORY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveLastMoodResult(res: EmotionScanResult) {
  try {
    localStorage.setItem(MOOD_STORAGE_KEY, JSON.stringify(res));
    const hist = getMoodHistory().slice(-19); // keep last 20
    hist.push(res);
    localStorage.setItem(MOOD_HISTORY_KEY, JSON.stringify(hist));
    window.dispatchEvent(new CustomEvent('officepet-mood-scanned', { detail: res }));
  } catch {}
}
