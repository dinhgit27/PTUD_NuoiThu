import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimationConfig, AnimationState, PetType, ShopItem, UserItem } from '../types';
import { PixelAuraParticles, PixelHeart, PixelShadow, PixelZzz } from './PixelFx';

export const STATE_FALLBACK: Record<string, string> = {
  YAWNING: 'SLEEPING',
  WAKING_UP: 'IDLE',
  EXERCISING: 'DANCING',
  THANKING: 'HAPPY',
  CELEBRATING: 'HAPPY',
  EVOLVING: 'HAPPY',
  WALKING: 'IDLE',
};

export function resolveAssetUrl(url?: string | null): string | undefined {
  if (!url) return undefined;
  if (
    typeof window !== 'undefined' &&
    window.location.protocol === 'file:' &&
    (url.startsWith('/sprites/') || url.startsWith('/uploads/') || url.startsWith('/backgrounds/'))
  ) {
    return `http://localhost:4000${url}`;
  }
  return url;
}

interface PixelPetCanvasProps {
  petType?: PetType;
  currentState?: AnimationState;
  scaleSize?: 'SMALL' | 'MEDIUM' | 'LARGE';
  speechBubble?: string | null;
  onPetClick?: () => void;
  showTooltip?: boolean;
  petName?: string;
  petLevel?: number;
  hunger?: number;
  happiness?: number;
  facingDirection?: 'left' | 'right';
  equippedItems?: UserItem[];
  disableWander?: boolean;
}

export const PixelPetCanvas: React.FC<PixelPetCanvasProps> = ({
  petType,
  currentState = 'IDLE',
  scaleSize = 'MEDIUM',
  speechBubble,
  onPetClick,
  showTooltip = true,
  petName = 'Pixel Pet',
  petLevel = 1,
  hunger = 80,
  happiness = 100,
  facingDirection = 'right',
  equippedItems = [],
  disableWander = false
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [loadedSheetVersion, setLoadedSheetVersion] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [hearts, setHearts] = useState<Array<{ id: number; x: number; y: number }>>([]);
  const [wanderOffset, setWanderOffset] = useState({ x: 0, y: 0 });
  const spriteImageRef = useRef<HTMLImageElement | null>(null);

  // Fit the frame into the selected size without distorting rectangular sprite cells.
  const configuredAspectRatio = petType?.naturalAspectRatio;
  const naturalAspectRatio = configuredAspectRatio && Number.isFinite(configuredAspectRatio) && configuredAspectRatio > 0
    ? configuredAspectRatio
    : 1;
  let baseSize = 128;
  if (scaleSize === 'SMALL') baseSize = 96;
  if (scaleSize === 'LARGE') baseSize = 192;

  const renderWidth = Math.max(1, Math.round(naturalAspectRatio >= 1 ? baseSize : baseSize * naturalAspectRatio));
  const renderHeight = Math.max(1, Math.round(naturalAspectRatio >= 1 ? baseSize / naturalAspectRatio : baseSize));

  // Check if a full skin is equipped (either pet-specific or generic)
  const equippedSkinItem = equippedItems.find(({ item }) => item.itemType === 'SKIN')?.item;
  const petSheetForSkin = (petType?.id && equippedSkinItem?.petSheets) ? equippedSkinItem.petSheets[petType.id] : null;
  const effectiveSkinSheetUrl = petSheetForSkin?.spriteSheetUrl || equippedSkinItem?.spriteSheetUrl;
  const effectiveSkinFrameConfig = petSheetForSkin?.frameConfig || equippedSkinItem?.frameConfig;
  const effectiveSkinAnimations = petSheetForSkin?.animations || equippedSkinItem?.animations;

  const effectiveSpriteSheetUrl = resolveAssetUrl(effectiveSkinSheetUrl || petType?.spriteSheetUrl);

  const rawFrameConfig = (effectiveSkinSheetUrl ? effectiveSkinFrameConfig : petType?.frameConfig) || petType?.frameConfig;
  const effectiveFrameConfig = useMemo(() => {
    if (typeof rawFrameConfig === 'string') {
      try {
        return JSON.parse(rawFrameConfig);
      } catch {
        return null;
      }
    }
    return rawFrameConfig;
  }, [rawFrameConfig]);

  const rawAnimations = (effectiveSkinSheetUrl ? effectiveSkinAnimations : petType?.animations) || petType?.animations;
  const effectiveAnimations = useMemo(() => {
    if (typeof rawAnimations === 'string') {
      try {
        return JSON.parse(rawAnimations);
      } catch {
        return null;
      }
    }
    return rawAnimations;
  }, [rawAnimations]);

  const frameWidth = effectiveFrameConfig?.frameWidth || 64;
  const frameHeight = effectiveFrameConfig?.frameHeight || 64;
  const sheetNaturalWidth = spriteImageRef.current?.naturalWidth;
  const calculatedCols = (sheetNaturalWidth && frameWidth > 0) ? Math.round(sheetNaturalWidth / frameWidth) : null;
  const totalColumns = calculatedCols && calculatedCols > 0 ? calculatedCols : (effectiveFrameConfig?.totalColumns || 12);

  // Load sprite sheet image
  useEffect(() => {
    if (!effectiveSpriteSheetUrl) {
      spriteImageRef.current = null;
      setImgLoaded(false);
      return;
    }

    let cancelled = false;
    setImgLoaded(false);

    const img = new Image();
    if (effectiveSpriteSheetUrl.startsWith('http://') || effectiveSpriteSheetUrl.startsWith('https://')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      if (cancelled) return;
      spriteImageRef.current = img;
      setImgLoaded(true);
      setLoadedSheetVersion(v => v + 1);
    };
    img.onerror = () => {
      if (!cancelled) {
        console.warn('Failed to load sprite sheet:', effectiveSpriteSheetUrl);
      }
    };
    img.src = effectiveSpriteSheetUrl;
    if (img.complete && img.naturalWidth > 0) {
      spriteImageRef.current = img;
      setImgLoaded(true);
      setLoadedSheetVersion(v => v + 1);
    }

    return () => {
      cancelled = true;
      img.onload = null;
      img.onerror = null;
    };
  }, [effectiveSpriteSheetUrl]);

  useEffect(() => {
    if (disableWander) {
      setWanderOffset({ x: 0, y: 0 });
      return;
    }
    let timeout: ReturnType<typeof setTimeout>;
    let mounted = true;
    const wander = () => {
      timeout = setTimeout(() => {
        if (!mounted) return;
        setWanderOffset({
          x: Math.round((Math.random() - 0.5) * 110),
          y: Math.round((Math.random() - 0.5) * 22)
        });
        wander();
      }, 3800 + Math.random() * 4200);
    };
    wander();
    return () => {
      mounted = false;
      clearTimeout(timeout);
    };
  }, [disableWander]);

  // Animation Loop
  useEffect(() => {
    if (!imgLoaded || !spriteImageRef.current) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // 1:1 Native pixel buffer to ensure true nearest-neighbor upscaling without downsampling blur
    const nativeWidth = frameWidth || 64;
    const nativeHeight = frameHeight || 64;
    if (canvas.width !== nativeWidth || canvas.height !== nativeHeight) {
      canvas.width = nativeWidth;
      canvas.height = nativeHeight;
    }
    ctx.imageSmoothingEnabled = false;
    (ctx as any).mozImageSmoothingEnabled = false;
    (ctx as any).webkitImageSmoothingEnabled = false;
    (ctx as any).msImageSmoothingEnabled = false;

    const rawState = currentState;
    const fallbackState = STATE_FALLBACK[rawState] || 'IDLE';
    const animConfig = effectiveAnimations?.[rawState] || effectiveAnimations?.[fallbackState] || effectiveAnimations?.['IDLE'] || {
      row: 0,
      frames: [0, 1, 2, 3, 4, 5],
      fps: 6,
      loop: true
    };

    let frames = animConfig.frames || [0, 1, 2, 3, 4, 5];
    let fps = animConfig.fps || 6;

    // 1. One-shot actions
    const ONE_SHOT_STATES = new Set(['WAKING_UP', 'YAWNING', 'THANKING', 'CELEBRATING', 'EVOLVING']);
    const isOneShot = ONE_SHOT_STATES.has(rawState) || animConfig.loop === false;

    // 2. Multi-frame Sustained Actions: Only apply intro-bypass for large humanoid sprite sheets (10+ frames)
    // Retro and standard animal pets (cat, corgi, rabbit, pigeon, husky, penguin... 4-6 frames) MUST cycle all frames smoothly!
    let loopStartIndex = 0;
    let loopEndIndex = frames.length - 1;

    const isLargeMultiFrameSheet = totalColumns >= 12 && frames.length >= 10;
    if (!isOneShot && isLargeMultiFrameSheet) {
      if (rawState === 'SLEEPING') {
        loopStartIndex = Math.min(4, frames.length - 2);
      } else if (['DANCING', 'HAPPY', 'TYPING', 'WAVING', 'DRINKING', 'EATING', 'EXERCISING', 'PETTING', 'HUNGRY', 'SAD'].includes(rawState)) {
        loopStartIndex = 2;
      }
    }

    const frameInterval = 1000 / fps;

    let currentFrameIndex = 0;
    let lastTime = performance.now();
    let animationFrameId: number;

    const render = (time: number) => {
      const delta = time - lastTime;
      if (delta >= frameInterval) {
        lastTime = time - (delta % frameInterval);

        if (!isOneShot) {
          if (loopStartIndex > 0 && loopStartIndex < loopEndIndex) {
            if (currentFrameIndex + 1 > loopEndIndex) {
              currentFrameIndex = loopStartIndex;
            } else {
              currentFrameIndex++;
            }
          } else {
            currentFrameIndex = (currentFrameIndex + 1) % frames.length;
          }
        } else {
          // For one-shot actions: loop smoothly so pet never freezes motionless as a statue
          currentFrameIndex = (currentFrameIndex + 1) % frames.length;
        }
      }

      const safeFrameIdx = (currentFrameIndex >= 0 && currentFrameIndex < frames.length) ? currentFrameIndex : 0;
      const rawFrameVal = Number.isFinite(frames[safeFrameIdx]) ? frames[safeFrameIdx] : 0;
      const explicitRow = typeof animConfig.row === 'number' ? animConfig.row : 0;
      const isFlatIndex = rawFrameVal >= totalColumns;
      const col = rawFrameVal % totalColumns;
      const row = isFlatIndex ? Math.floor(rawFrameVal / totalColumns) : explicitRow;

      const sx = col * frameWidth;
      const sy = row * frameHeight;

      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, nativeWidth, nativeHeight);

      if (spriteImageRef.current) {
        ctx.drawImage(
          spriteImageRef.current,
          sx,
          sy,
          frameWidth,
          frameHeight,
          0,
          0,
          nativeWidth,
          nativeHeight
        );
      }

      animationFrameId = requestAnimationFrame(render);
    };

    animationFrameId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [imgLoaded, loadedSheetVersion, currentState, petType?.id, effectiveSpriteSheetUrl, effectiveAnimations, renderWidth, renderHeight, frameWidth, frameHeight, totalColumns]);

  useEffect(() => {
    if (!showInfo) return;
    const timer = setTimeout(() => {
      setShowInfo(false);
    }, 6000);

    const handleOutsideClick = () => {
      setShowInfo(false);
    };

    window.addEventListener('click', handleOutsideClick);
    window.addEventListener('blur', handleOutsideClick);

    return () => {
      clearTimeout(timer);
      window.removeEventListener('click', handleOutsideClick);
      window.removeEventListener('blur', handleOutsideClick);
    };
  }, [showInfo]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    const rect = canvasRef.current?.getBoundingClientRect();
    if (rect) {
      const clickX = e.clientX - rect.left;
      const clickY = e.clientY - rect.top;
      const newHeart = { id: Date.now() + Math.random(), x: clickX, y: clickY };
      setHearts(prev => [...prev, newHeart]);
      setTimeout(() => {
        setHearts(prev => prev.filter(h => h.id !== newHeart.id));
      }, 1000);
    }
    setShowInfo(prev => !prev);
    if (onPetClick) onPetClick();
  };

  const auraEffect = (['HEARTS', 'GLOW', 'SPARKLE'] as const).find(effect =>
    equippedItems.some(({ item }) => item.effect === effect)
  );

  const getEquippedItemStyle = (slot: UserItem['item']['equipSlot'], itemType: string): React.CSSProperties => {
    const resolvedSlot = slot === 'AUTO'
      ? itemType === 'SKIN' ? 'BODY' : itemType === 'HAT' ? 'HEAD' : 'AURA'
      : slot || (itemType === 'SKIN' ? 'BODY' : itemType === 'HAT' ? 'HEAD' : 'AURA');
    const positions: Record<string, React.CSSProperties> = {
      BODY: { inset: 0, width: '100%', height: '100%' },
      HEAD: { top: '1%', left: '25%', width: '50%', height: '42%' },
      HAND: { top: '38%', right: '-12%', width: '38%', height: '38%' },
      FEET: { bottom: '-3%', left: '30%', width: '40%', height: '30%' },
      AURA: { inset: '-8%', width: '116%', height: '116%' }
    };
    return {
      position: 'absolute',
      objectFit: 'contain',
      imageRendering: 'pixelated',
      pointerEvents: 'none',
      ...(positions[resolvedSlot] || positions.AURA),
      transform: facingDirection === 'left' ? 'scaleX(-1)' : undefined
    };
  };

  return (
    <div
      className="relative inline-flex flex-col items-center select-none cursor-pointer group"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      style={{
        width: renderWidth,
        height: renderHeight,
        transform: disableWander
          ? undefined
          : `translate3d(${Math.round(wanderOffset.x)}px, ${Math.round(wanderOffset.y)}px, 0)`,
        transition: disableWander ? undefined : 'transform 2200ms ease-in-out',
        willChange: disableWander ? undefined : 'transform',
        backfaceVisibility: 'hidden',
        WebkitBackfaceVisibility: 'hidden',
      }}
    >
      {/* Peaceful Zzz bubble when SLEEPING */}
      {currentState === 'SLEEPING' && !speechBubble && (
        <div className="absolute -top-6 right-0 z-30 select-none pointer-events-none">
          <PixelZzz px={2} />
        </div>
      )}

      {/* Interactive Speech Bubble */}
      {speechBubble && (
        <div className="absolute bottom-[calc(100%+8px)] left-1/2 z-30 w-max max-w-[240px] -translate-x-1/2 whitespace-normal break-words rounded-xl border-2 border-slate-900 bg-[#fffcf7] px-3 py-1.5 text-center text-[11px] font-bold leading-snug text-slate-900 shadow-[2px_2px_0_#0f172a] font-sans animate-fade-in pointer-events-none select-none">
          {speechBubble}
          <div className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-2.5 h-2.5 bg-[#fffcf7] border-r-2 border-b-2 border-slate-900 rotate-45" />
        </div>
      )}

      {/* Floating Hearts on Petting */}
      {hearts.map(h => (
        <span
          key={h.id}
          className="px-fx-float-up absolute z-30 pointer-events-none"
          style={{ left: h.x, top: h.y }}
        >
          <PixelHeart px={2} tone="red" />
        </span>
      ))}

      {/* Hạt hào quang pixel theo hiệu ứng trang bị */}
      {auraEffect && <PixelAuraParticles effect={auraEffect} />}

      {/* Pixel Ground Shadow */}
      <div className="absolute bottom-1 left-1/2 -translate-x-1/2 pointer-events-none -z-10">
        <PixelShadow widthPx={80} />
      </div>

      {/* Pixel Canvas */}
      <canvas
        ref={canvasRef}
        onClick={handleCanvasClick}
        style={{
          imageRendering: 'pixelated',
          width: `${renderWidth}px`,
          height: `${renderHeight}px`,
          transform: facingDirection === 'left' ? 'scaleX(-1)' : 'none',
          willChange: 'transform',
          backfaceVisibility: 'hidden',
          WebkitBackfaceVisibility: 'hidden',
        }}
        className="pixel-canvas transition-transform duration-100 active:scale-95"
      />

      {equippedItems
        .filter(({ item }) => item.itemType !== 'FOOD' && (!effectiveSkinSheetUrl || item.itemType !== 'SKIN'))
        .map(({ id, item }) => {
          const style = getEquippedItemStyle(item.equipSlot, item.itemType);
          const petSheet = (petType?.id && item.petSheets) ? item.petSheets[petType.id] : null;
          const sheetUrl = resolveAssetUrl(petSheet?.spriteSheetUrl || item.spriteSheetUrl);
          const sheetConfig = petSheet?.frameConfig || item.frameConfig;
          const sheetAnims = petSheet?.animations || item.animations;

          if (sheetUrl && sheetConfig && sheetAnims) {
            return (
              <AnimatedEquipmentLayer
                key={id}
                item={{
                  ...item,
                  spriteSheetUrl: sheetUrl,
                  frameConfig: sheetConfig,
                  animations: sheetAnims
                }}
                currentState={currentState}
                width={renderWidth}
                height={renderHeight}
                style={style}
              />
            );
          }
          return (
            <img
              key={id}
              src={resolveAssetUrl(item.imageUrl)}
              alt={item.name}
              title={item.name}
              className={`pixel-art pet-equipment-layer pet-equipment-${item.effect || 'NONE'}`}
              style={{
                imageRendering: 'pixelated',
                willChange: 'transform',
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
                ...style
              }}
            />
          );
        })}

      {/* Click-to-show Info Box (US-U02: AC4) */}
      {showTooltip && showInfo && (
        <div className="absolute -bottom-20 z-30 w-48 p-2.5 bg-slate-900/95 text-white border border-slate-700/80 rounded-xl shadow-lg text-[10px] pointer-events-none font-sans backdrop-blur-sm">
          <div className="font-bold text-[10px] text-amber-400 truncate mb-1">
            {petName} (Lv.{petLevel})
          </div>
          <div className="flex justify-between text-slate-300">
            <span>Đói:</span>
            <span className={hunger < 30 ? 'text-rose-400 font-bold' : 'text-emerald-400 font-bold'}>
              {hunger}%
            </span>
          </div>
          <div className="flex justify-between text-slate-300">
            <span>Hạnh phúc:</span>
            <span className="text-amber-300 font-bold">{happiness}%</span>
          </div>
          <div className="mt-1 pt-1 border-t border-slate-700/80 text-slate-400 truncate">
            Trạng thái: <span className="text-amber-300 font-bold">{currentState}</span>
          </div>
        </div>
      )}
    </div>
  );
};

interface AnimatedEquipmentLayerProps {
  item: ShopItem;
  currentState: AnimationState;
  width: number;
  height: number;
  style: React.CSSProperties;
}

const AnimatedEquipmentLayer: React.FC<AnimatedEquipmentLayerProps> = ({
  item,
  currentState,
  width,
  height,
  style
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const [imageLoaded, setImageLoaded] = useState(false);
  const frameConfig = item.frameConfig;
  const animations = item.animations;

  useEffect(() => {
    if (!item.spriteSheetUrl) return;
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => {
      imageRef.current = image;
      setImageLoaded(true);
    };
    image.onerror = () => console.warn('Failed to load equipment sprite sheet:', item.spriteSheetUrl);
    image.src = item.spriteSheetUrl;
    return () => {
      image.onload = null;
      image.onerror = null;
      imageRef.current = null;
      setImageLoaded(false);
    };
  }, [item.spriteSheetUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const image = imageRef.current;
    const rawState = currentState === 'WALKING' ? 'IDLE' : currentState;
    const fallbackState = STATE_FALLBACK[rawState] || 'IDLE';
    const animation: AnimationConfig | undefined = animations?.[rawState] || animations?.[fallbackState] || animations?.IDLE;
    if (!imageLoaded || !canvas || !image || !frameConfig || !animation || animation.frames.length === 0) return;
    const context = canvas.getContext('2d');
    if (!context) return;

    const fWidth = frameConfig.frameWidth || 64;
    const fHeight = frameConfig.frameHeight || 64;
    if (canvas.width !== fWidth || canvas.height !== fHeight) {
      canvas.width = fWidth;
      canvas.height = fHeight;
    }
    context.imageSmoothingEnabled = false;
    (context as any).mozImageSmoothingEnabled = false;
    (context as any).webkitImageSmoothingEnabled = false;
    (context as any).msImageSmoothingEnabled = false;

    let effectiveFrames = animation.frames;
    if (rawState === 'SLEEPING' && effectiveFrames.length <= 5 && effectiveFrames.length > 1) {
      effectiveFrames = [effectiveFrames[0]];
    }

    const totalCols = frameConfig.totalColumns || 12;
    let loopStartIndex = 0;
    let loopEndIndex = effectiveFrames.length - 1;

    if (animation.loop !== false && totalCols >= 8 && effectiveFrames.length >= 6) {
      if (rawState === 'SLEEPING') {
        loopStartIndex = Math.min(5, effectiveFrames.length - 1);
      } else if (rawState === 'DANCING' || rawState === 'HAPPY' || rawState === 'TYPING' || rawState === 'PETTING' || rawState === 'HUNGRY' || rawState === 'SAD') {
        loopStartIndex = 2;
      } else if (rawState === 'WAVING' || rawState === 'DRINKING') {
        loopStartIndex = 2;
        loopEndIndex = Math.max(loopStartIndex + 2, effectiveFrames.length - 3);
      } else if (rawState === 'EATING') {
        loopStartIndex = effectiveFrames.length >= 10 ? 3 : 2;
        loopEndIndex = Math.max(loopStartIndex + 2, effectiveFrames.length - 3);
      } else if (rawState === 'EXERCISING') {
        loopStartIndex = 2;
        loopEndIndex = Math.max(loopStartIndex + 2, effectiveFrames.length - 2);
      }
    }

    const frameDuration = 1000 / Math.max(1, animation.fps || 6);
    let frameIndex = 0;
    let lastTime = performance.now();
    let animationFrameId = 0;

    const render = (time: number) => {
      if (time - lastTime >= frameDuration) {
        lastTime = time - ((time - lastTime) % frameDuration);
        if (animation.loop !== false) {
          if (loopStartIndex > 0 || loopEndIndex < effectiveFrames.length - 1) {
            if (frameIndex + 1 > loopEndIndex) {
              frameIndex = loopStartIndex;
            } else {
              frameIndex++;
            }
          } else {
            frameIndex = (frameIndex + 1) % effectiveFrames.length;
          }
        } else {
          frameIndex = Math.min(frameIndex + 1, effectiveFrames.length - 1);
        }
      }
      const globalFrame = effectiveFrames[frameIndex] ?? 0;
      const totalCols = frameConfig.totalColumns || 12;
      const sourceX = (globalFrame % totalCols) * fWidth;
      const sourceY = Math.floor(globalFrame / totalCols) * fHeight;
      context.clearRect(0, 0, fWidth, fHeight);
      context.drawImage(
        image,
        sourceX,
        sourceY,
        fWidth,
        fHeight,
        0,
        0,
        fWidth,
        fHeight
      );
      animationFrameId = requestAnimationFrame(render);
    };

    animationFrameId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animationFrameId);
  }, [imageLoaded, currentState, animations, frameConfig]);

  return (
    <canvas
      ref={canvasRef}
      width={frameConfig?.frameWidth || 64}
      height={frameConfig?.frameHeight || 64}
      title={item.name}
      aria-label={item.name}
      className={`pixel-canvas pet-equipment-layer pet-equipment-${item.effect || 'NONE'}`}
      style={{
        imageRendering: 'pixelated',
        pointerEvents: 'none',
        width: '100%',
        height: '100%',
        willChange: 'transform',
        backfaceVisibility: 'hidden',
        WebkitBackfaceVisibility: 'hidden',
        ...style
      }}
    />
  );
};
