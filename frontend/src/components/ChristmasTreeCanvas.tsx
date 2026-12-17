import React, { useEffect, useRef, useState } from 'react';
import { Heart, Trash2, X } from 'lucide-react';
import { GardenOrnamentCatalogItem, GardenTreeOrnament, GardenTreeTypeItem, OrnamentStyle } from '../types';
import { resolveAssetUrl } from './PixelPetCanvas';
import { PixelHeart, PixelPlus, PixelTreeTwinkles } from './PixelFx';

export const TREE_SHEET_URL = '/sprites/garden/christmas_tree_sheet.png';
const TREE_COLUMNS = 4;
const TREE_ROWS = 4;
const TREE_FRAMES = TREE_COLUMNS * TREE_ROWS;
const TREE_FPS = 8;

export const ORNAMENT_OPTIONS: Array<{ id: OrnamentStyle; label: string }> = [
  { id: 'red', label: 'Đỏ' },
  { id: 'gold', label: 'Vàng' },
  { id: 'blue', label: 'Xanh dương' },
  { id: 'pink', label: 'Hồng' },
  { id: 'green_stripe', label: 'Xanh lá sọc vàng' },
  { id: 'candy', label: 'Kẹo đỏ-trắng' },
  { id: 'gold_pattern', label: 'Vàng họa tiết' },
  { id: 'snowflake', label: 'Bông tuyết' }
];

export const ornamentImageUrl = (style: string, catalog?: GardenOrnamentCatalogItem[]) => {
  const matched = catalog?.find(o => o.id === style);
  return resolveAssetUrl(matched?.imageUrl || `/sprites/garden/ornaments/${style}.png`) ?? '';
};

/**
 * Tọa độ (tính theo % khung cây) của các nhánh treo quả cầu. Các hàng được dàn theo
 * hình tam giác của tán thông; thứ tự mở khóa được xáo (bước 7, nguyên tố cùng nhau với 20)
 * để những nhánh đầu tiên rải đều quanh cây thay vì chỉ dồn ở đáy.
 */
const SLOT_ROWS: Array<{ y: number; count: number }> = [
  { y: 25, count: 1 },
  { y: 34, count: 2 },
  { y: 43, count: 3 },
  { y: 52, count: 3 },
  { y: 61, count: 4 },
  { y: 70, count: 4 },
  { y: 78, count: 3 }
];

export const TREE_SLOTS: ReadonlyArray<{ x: number; y: number }> = (() => {
  const reading: Array<{ x: number; y: number }> = [];
  for (const row of SLOT_ROWS) {
    const halfWidth = ((row.y - 10) / 80) * 40 * 0.78;
    for (let i = 0; i < row.count; i += 1) {
      const t = row.count === 1 ? 0 : (i / (row.count - 1)) * 2 - 1;
      reading.push({ x: 50 + t * halfWidth, y: row.y });
    }
  }
  return reading.map((_, i) => reading[(i * 7) % reading.length]);
})();

interface ChristmasTreeCanvasProps {
  gardenLevel: number;
  treeType?: GardenTreeTypeItem | null;
  ornamentCatalog?: GardenOrnamentCatalogItem[];
  ornaments: GardenTreeOrnament[];
  slotCount: number;
  selectedOrnament: GardenTreeOrnament | null;
  busy: boolean;
  readOnly?: boolean;
  onTreeClick: () => void;
  onEmptySlotClick: (slot: number) => void;
  onOrnamentClick: (ornament: GardenTreeOrnament) => void;
  onCloseSelected: () => void;
  onBless: (ornament: GardenTreeOrnament) => void;
  onRemove: (ornament: GardenTreeOrnament) => void;
}

export const ChristmasTreeCanvas: React.FC<ChristmasTreeCanvasProps> = ({
  gardenLevel,
  treeType,
  ornamentCatalog,
  ornaments,
  slotCount,
  selectedOrnament,
  busy,
  readOnly = false,
  onTreeClick,
  onEmptySlotClick,
  onOrnamentClick,
  onCloseSelected,
  onBless,
  onRemove
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [sheet, setSheet] = useState<HTMLImageElement | null>(null);

  const sheetUrl = treeType?.spriteSheetUrl || TREE_SHEET_URL;
  const treeCols = Math.max(1, treeType?.columns || TREE_COLUMNS);
  const treeRows = Math.max(1, treeType?.rows || TREE_ROWS);
  const treeFrames = treeCols * treeRows;
  const treeFps = Math.max(1, treeType?.fps || TREE_FPS);

  useEffect(() => {
    setSheet(null);
    const image = new Image();
    image.onload = () => setSheet(image);
    image.src = resolveAssetUrl(sheetUrl) ?? sheetUrl;
    return () => {
      image.onload = null;
    };
  }, [sheetUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !sheet) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const frameWidth = sheet.naturalWidth / treeCols;
    const frameHeight = sheet.naturalHeight / treeRows;
    canvas.width = frameWidth;
    canvas.height = frameHeight;
    ctx.imageSmoothingEnabled = false;

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let request = 0;
    let lastFrame = -1;
    const start = performance.now();

    const render = (now: number) => {
      const frame =
        reduceMotion || treeFrames <= 1
          ? 0
          : Math.floor(((now - start) / 1000) * treeFps) % treeFrames;
      if (frame !== lastFrame) {
        lastFrame = frame;
        const col = frame % treeCols;
        const row = Math.floor(frame / treeCols);
        ctx.clearRect(0, 0, frameWidth, frameHeight);
        ctx.drawImage(
          sheet,
          col * frameWidth,
          row * frameHeight,
          frameWidth,
          frameHeight,
          0,
          0,
          frameWidth,
          frameHeight
        );
      }
      if (!reduceMotion && treeFrames > 1) request = window.requestAnimationFrame(render);
    };
    request = window.requestAnimationFrame(render);

    return () => window.cancelAnimationFrame(request);
  }, [sheet, treeCols, treeRows, treeFrames, treeFps]);

  const ornamentBySlot = new Map(ornaments.map(o => [o.slot, o]));
  const maxTreeSlots = Math.min(TREE_SLOTS.length, treeType?.slotCount || TREE_SLOTS.length);
  const visibleSlots = Math.min(slotCount, maxTreeSlots);
  const treeScale = 0.9 + Math.min(5, Math.max(1, gardenLevel)) * 0.04;

  return (
    <div
      className="relative"
      style={{ width: 168, height: 288, transform: `scale(${treeScale})`, transformOrigin: 'bottom center' }}
    >
      <PixelTreeTwinkles level={gardenLevel} />
      <canvas
        ref={canvasRef}
        onClick={onTreeClick}
        aria-label="Cây Thông Chung của phòng"
        className="absolute inset-0 h-full w-full cursor-pointer"
        style={{ imageRendering: 'pixelated' }}
      />

      {Array.from({ length: visibleSlots }, (_, slot) => {
        const pos = TREE_SLOTS[slot];
        const ornament = ornamentBySlot.get(slot);
        if (!ornament && readOnly) {
          return null;
        }
        const isSelected = ornament && selectedOrnament?.id === ornament.id;
        return (
          <button
            key={slot}
            type="button"
            onClick={e => {
              e.stopPropagation();
              if (ornament) onOrnamentClick(ornament);
              else if (!readOnly) onEmptySlotClick(slot);
            }}
            title={
              ornament
                ? `${ornament.userName}: ${ornament.wish}`
                : 'Nhánh trống - bấm để treo quả cầu & gửi lời chúc'
            }
            style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
            className={`absolute -translate-x-1/2 -translate-y-1/2 flex items-center justify-center transition-transform hover:scale-125 cursor-pointer ${
              ornament
                ? `h-[22px] w-[22px] ${isSelected ? 'scale-125 drop-shadow-[0_0_6px_#fde047]' : 'animate-[pulse_3s_ease-in-out_infinite]'}`
                : 'h-[18px] w-[18px] px-fx-bob'
            }`}
          >
            {ornament ? (
              <img
                src={ornamentImageUrl(ornament.style, ornamentCatalog)}
                alt={ornament.wish}
                draggable={false}
                className="h-full w-full"
                style={{ imageRendering: 'pixelated' }}
              />
            ) : (
              <PixelPlus px={2} />
            )}
          </button>
        );
      })}

      {selectedOrnament && (
        <div
          onClick={e => e.stopPropagation()}
          className="absolute left-1/2 top-full z-40 mt-2 w-60 -translate-x-1/2 rounded-2xl border-2 border-slate-900 bg-[#fffcf7] p-3 text-left shadow-[3px_3px_0px_#0f172a]"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <img
                src={ornamentImageUrl(selectedOrnament.style, ornamentCatalog)}
                alt=""
                className="h-7 w-7 shrink-0"
                style={{ imageRendering: 'pixelated' }}
              />
              <div className="min-w-0">
                <div className="truncate text-[11px] font-black text-slate-900">{selectedOrnament.userName}</div>
                <div className="text-[10px] font-semibold text-rose-600">
                  <span className="inline-flex items-center gap-1">
                    <PixelHeart px={1} tone="red" /> {selectedOrnament.hearts} lượt chúc phúc
                  </span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onCloseSelected}
              aria-label="Đóng"
              className="rounded-md p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-800"
            >
              <X size={14} />
            </button>
          </div>
          <p className="mt-2 rounded-xl bg-amber-50 px-2.5 py-2 text-xs font-semibold leading-relaxed text-slate-800 border border-amber-200 break-words">
            “{selectedOrnament.wish}”
          </p>
          <div className="mt-2.5 flex flex-col gap-1.5">
            {readOnly ? (
              <div className="rounded-xl bg-sky-50 border border-sky-200 px-2.5 py-1.5 text-[10px] font-bold text-sky-800 text-center">
                👀 Khách thăm chỉ xem lời chúc (Tham gia phòng chính để chúc phúc)
              </div>
            ) : selectedOrnament.isMine ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => onRemove(selectedOrnament)}
                className="flex w-full items-center justify-center gap-1 rounded-xl border-2 border-slate-900 bg-slate-100 px-2 py-1.5 text-[11px] font-black text-slate-800 hover:bg-rose-100 disabled:opacity-50"
              >
                <Trash2 size={12} /> Gỡ quả cầu của tôi
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={busy || selectedOrnament.hasBlessed}
                  onClick={() => onBless(selectedOrnament)}
                  className="flex w-full items-center justify-center gap-1 rounded-xl border-2 border-slate-900 bg-rose-400 px-2 py-1.5 text-[11px] font-black text-slate-950 hover:bg-rose-300 disabled:bg-slate-200 disabled:text-slate-500"
                >
                  <Heart size={12} className="fill-current" />
                  {selectedOrnament.hasBlessed ? 'Đã thả tim' : 'Thả tim chúc phúc (+5 EXP)'}
                </button>
                {selectedOrnament.canRemove && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onRemove(selectedOrnament)}
                    className="flex w-full items-center justify-center gap-1 rounded-xl border border-rose-300 bg-rose-50 px-2 py-1 text-[10px] font-black text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                  >
                    <Trash2 size={11} /> Chủ phòng gỡ quả cầu này
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
