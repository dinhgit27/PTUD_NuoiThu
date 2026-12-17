import React, { useEffect, useState } from 'react';
import { CheckCircle, Eye, EyeOff, Plus, RefreshCw, Sparkles, Trash2, TreePine, Upload } from 'lucide-react';
import { api } from '../services/api';
import { GardenOrnamentCatalogItem, GardenTreeTypeItem } from '../types';
import { resolveAssetUrl } from './PixelPetCanvas';

export const AdminTreeManagement: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [featureEnabled, setFeatureEnabled] = useState(true);
  const [defaultTreeTypeId, setDefaultTreeTypeId] = useState('christmas_tree');
  const [treeTypes, setTreeTypes] = useState<GardenTreeTypeItem[]>([]);
  const [ornaments, setOrnaments] = useState<GardenOrnamentCatalogItem[]>([]);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Form thêm loại cây mới (mặc định chuẩn sheet 4x4 và tự nhận diện khi chọn ảnh)
  const [newTreeName, setNewTreeName] = useState('');
  const [newTreeDesc, setNewTreeDesc] = useState('');
  const [newTreeUrl, setNewTreeUrl] = useState('');
  const [newTreeFile, setNewTreeFile] = useState<File | null>(null);
  const [newTreePreviewUrl, setNewTreePreviewUrl] = useState<string>('');
  const [newTreeCols, setNewTreeCols] = useState(4);
  const [newTreeRows, setNewTreeRows] = useState(4);
  const [newTreeFps, setNewTreeFps] = useState(8);
  const [newTreeSlots, setNewTreeSlots] = useState(20);
  const [newTreeRemoveBg, setNewTreeRemoveBg] = useState(true);
  const [showManualGrid, setShowManualGrid] = useState(false);

  // Form thêm đồ treo mới
  const [newOrnLabel, setNewOrnLabel] = useState('');
  const [newOrnUrl, setNewOrnUrl] = useState('');
  const [newOrnFile, setNewOrnFile] = useState<File | null>(null);
  const [newOrnRemoveBg, setNewOrnRemoveBg] = useState(true);

  const applySnapshot = (data: any) => {
    setFeatureEnabled(Boolean(data?.featureEnabled ?? true));
    if (data?.defaultTreeTypeId) setDefaultTreeTypeId(data.defaultTreeTypeId);
    if (Array.isArray(data?.treeTypes)) setTreeTypes(data.treeTypes);
    if (Array.isArray(data?.ornaments)) setOrnaments(data.ornaments);
  };

  const fetchConfig = async () => {
    setLoading(true);
    try {
      const res = await api.getAdminGardenTrees();
      applySnapshot(res.data);
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err?.response?.data?.error || 'Không tải được cấu hình Cây Chung.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchConfig();
  }, []);

  // Tự nhận diện lưới cột x hàng khi chọn file hoặc nhập URL ảnh cây
  useEffect(() => {
    let objectUrl = '';
    const src = newTreeFile ? (objectUrl = URL.createObjectURL(newTreeFile)) : newTreeUrl.trim();
    if (!src) {
      setNewTreePreviewUrl('');
      return;
    }
    setNewTreePreviewUrl(src);

    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      if (w > 0 && h > 0) {
        const ratio = w / h;
        // Sheet chuẩn cây (như sheet 4x4 của cây thông hoặc cây anh đào)
        if (w >= 256 && h >= 256 && ratio >= 0.5 && ratio <= 1.25) {
          setNewTreeCols(4);
          setNewTreeRows(4);
        } else if (ratio >= 1.8) {
          setNewTreeCols(Math.min(12, Math.max(2, Math.round(ratio))));
          setNewTreeRows(1);
        } else {
          setNewTreeCols(4);
          setNewTreeRows(4);
        }
      }
    };
    img.src = src;

    return () => {
      img.onload = null;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [newTreeFile, newTreeUrl]);

  const handleToggleFeature = async () => {
    if (busy) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await api.toggleAdminGardenTreeFeature(!featureEnabled);
      applySnapshot(res.data);
      setStatusMsg({ type: 'ok', text: res.data?.message || 'Đã cập nhật trạng thái Cây Chung!' });
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err?.response?.data?.error || 'Không thể bật/tắt tính năng Cây.' });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateTree = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!newTreeName.trim()) {
      setStatusMsg({ type: 'err', text: 'Vui lòng nhập tên loại cây mới.' });
      return;
    }
    if (!newTreeFile && !newTreeUrl.trim()) {
      setStatusMsg({ type: 'err', text: 'Vui lòng chọn file ảnh hoặc nhập đường dẫn ảnh cây.' });
      return;
    }
    setBusy(true);
    setStatusMsg(null);
    try {
      const fd = new FormData();
      fd.append('name', newTreeName.trim());
      fd.append('description', newTreeDesc.trim());
      if (newTreeFile) fd.append('file', newTreeFile);
      else fd.append('spriteSheetUrl', newTreeUrl.trim());
      fd.append('columns', String(newTreeCols));
      fd.append('rows', String(newTreeRows));
      fd.append('fps', String(newTreeFps));
      fd.append('slotCount', String(newTreeSlots));
      fd.append('removeBg', String(newTreeRemoveBg));
      const res = await api.createAdminTreeType(fd);
      applySnapshot(res.data);
      setNewTreeName('');
      setNewTreeDesc('');
      setNewTreeUrl('');
      setNewTreeFile(null);
      setNewTreePreviewUrl('');
      setStatusMsg({ type: 'ok', text: res.data?.message || 'Đã thêm loại cây mới!' });
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err?.response?.data?.error || 'Không thể thêm loại cây mới.' });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleTreeActive = async (tree: GardenTreeTypeItem) => {
    if (busy) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await api.updateAdminTreeType(tree.id, { isActive: !tree.isActive });
      applySnapshot(res.data);
      setStatusMsg({
        type: 'ok',
        text: !tree.isActive ? `Đã bật loại cây "${tree.name}".` : `Đã tắt loại cây "${tree.name}".`
      });
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err?.response?.data?.error || 'Không thể cập nhật loại cây.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSetDefaultTree = async (tree: GardenTreeTypeItem) => {
    if (busy) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await api.updateAdminTreeType(tree.id, { isDefault: true, isActive: true });
      applySnapshot(res.data);
      setStatusMsg({ type: 'ok', text: `Đã đặt "${tree.name}" làm cây mặc định toàn hệ thống.` });
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err?.response?.data?.error || 'Không thể đặt cây mặc định.' });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteTree = async (tree: GardenTreeTypeItem) => {
    if (busy || tree.isDefault) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await api.deleteAdminTreeType(tree.id);
      applySnapshot(res.data);
      setStatusMsg({ type: 'ok', text: `Đã xóa loại cây "${tree.name}".` });
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err?.response?.data?.error || 'Không thể xóa loại cây.' });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateOrnament = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!newOrnLabel.trim()) {
      setStatusMsg({ type: 'err', text: 'Vui lòng nhập tên đồ treo mới.' });
      return;
    }
    if (!newOrnFile && !newOrnUrl.trim()) {
      setStatusMsg({ type: 'err', text: 'Vui lòng chọn file ảnh hoặc nhập đường dẫn ảnh đồ treo.' });
      return;
    }
    setBusy(true);
    setStatusMsg(null);
    try {
      const fd = new FormData();
      fd.append('label', newOrnLabel.trim());
      if (newOrnFile) fd.append('file', newOrnFile);
      else fd.append('imageUrl', newOrnUrl.trim());
      fd.append('removeBg', String(newOrnRemoveBg));
      const res = await api.createAdminOrnament(fd);
      applySnapshot(res.data);
      setNewOrnLabel('');
      setNewOrnUrl('');
      setNewOrnFile(null);
      setStatusMsg({ type: 'ok', text: res.data?.message || 'Đã thêm đồ treo mới!' });
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err?.response?.data?.error || 'Không thể thêm đồ treo mới.' });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleOrnament = async (item: GardenOrnamentCatalogItem) => {
    if (busy) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await api.updateAdminOrnament(item.id, { isActive: !item.isActive });
      applySnapshot(res.data);
      setStatusMsg({
        type: 'ok',
        text: !item.isActive ? `Đã bật đồ treo "${item.label}".` : `Đã tắt đồ treo "${item.label}".`
      });
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err?.response?.data?.error || 'Không thể cập nhật đồ treo.' });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteOrnament = async (item: GardenOrnamentCatalogItem) => {
    if (busy || item.isDefault) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await api.deleteAdminOrnament(item.id);
      applySnapshot(res.data);
      setStatusMsg({ type: 'ok', text: `Đã xóa đồ treo "${item.label}".` });
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err?.response?.data?.error || 'Không thể xóa đồ treo.' });
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="pixel-box rounded-2xl p-8 flex items-center justify-center gap-2 text-xs font-bold text-slate-600">
        <RefreshCw size={16} className="animate-spin text-amber-500" />
        Đang tải cấu hình Cây Chung & Đồ Treo...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {statusMsg && (
        <div
          className={`px-4 py-3 rounded-xl border-2 border-slate-900 text-xs font-black flex items-center justify-between shadow-[2px_2px_0px_#0f172a] ${
            statusMsg.type === 'ok' ? 'bg-emerald-100 text-emerald-900' : 'bg-rose-100 text-rose-900'
          }`}
        >
          <span>{statusMsg.text}</span>
          <button type="button" onClick={() => setStatusMsg(null)} className="underline text-[11px] cursor-pointer">
            Đóng
          </button>
        </div>
      )}

      {/* 1. BẬT / TẮT CHỨC NĂNG CÂY TOÀN HỆ THỐNG */}
      <div className="pixel-box rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-emerald-400 border-2 border-slate-900 flex items-center justify-center text-slate-950 shadow-[2px_2px_0px_#0f172a] shrink-0">
            <TreePine size={22} />
          </div>
          <div>
            <h3 className="text-sm font-black text-slate-950">Trạng thái Chức Năng Cây Chung (Toàn hệ thống)</h3>
            <p className="text-xs text-slate-600 mt-0.5 font-medium">
              Khi tắt, cây chung và tính năng tưới cây / thả tim / treo đồ trang trí sẽ tạm ẩn ở tất cả các phòng. Chủ phòng vẫn có quyền bật/tắt riêng trong phòng của mình khi hệ thống đang bật.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => void handleToggleFeature()}
          className={`px-4 py-2.5 rounded-xl border-2 border-slate-900 font-black text-xs shadow-[0_3px_0_#0f172a] active:translate-y-[1px] active:shadow-none transition cursor-pointer shrink-0 ${
            featureEnabled
              ? 'bg-emerald-400 hover:bg-emerald-300 text-slate-950'
              : 'bg-slate-200 hover:bg-slate-300 text-slate-800'
          }`}
        >
          {featureEnabled ? '🟢 ĐANG BẬT • Nhấn để Tắt' : '🔴 ĐANG TẮT • Nhấn để Bật'}
        </button>
      </div>

      {/* 2. QUẢN LÝ LOẠI CÂY XUẤT HIỆN & THÊM CÂY MỚI */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 pixel-box rounded-2xl p-5 space-y-3.5 h-fit">
          <div className="flex items-center gap-2 border-b-2 border-slate-900/10 pb-2.5">
            <Plus size={16} className="text-emerald-600" />
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-900">Thêm Loại Cây Mới</h4>
          </div>
          <form onSubmit={e => void handleCreateTree(e)} className="space-y-3">
            <div>
              <label className="block text-[11px] font-black text-slate-800 mb-1">Tên loại cây *</label>
              <input
                type="text"
                value={newTreeName}
                onChange={e => setNewTreeName(e.target.value)}
                placeholder="VD: Cây Hoa Anh Đào / Cây Tài Lộc"
                className="w-full px-3 py-2 rounded-xl border-2 border-slate-900 bg-white text-xs font-bold"
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-black text-slate-800 mb-1">Mô tả ngắn</label>
              <input
                type="text"
                value={newTreeDesc}
                onChange={e => setNewTreeDesc(e.target.value)}
                placeholder="Mô tả hiển thị cho các phòng..."
                className="w-full px-3 py-2 rounded-xl border-2 border-slate-900 bg-white text-xs font-medium"
              />
            </div>
            <div>
              <label className="block text-[11px] font-black text-slate-800 mb-1">Ảnh / Sprite Sheet cây *</label>
              <div className="flex flex-col gap-2">
                <label className="flex items-center justify-center gap-2 px-3 py-2 rounded-xl border-2 border-dashed border-slate-900 bg-amber-50 hover:bg-amber-100 text-xs font-black text-slate-900 cursor-pointer">
                  <Upload size={14} />
                  <span>{newTreeFile ? newTreeFile.name : 'Chọn file ảnh PNG / GIF / SVG'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                    onChange={e => setNewTreeFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </label>
                <input
                  type="text"
                  value={newTreeUrl}
                  onChange={e => setNewTreeUrl(e.target.value)}
                  placeholder="Hoặc dán đường dẫn ảnh (/sprites/garden/...)"
                  className="w-full px-3 py-1.5 rounded-xl border-2 border-slate-300 focus:border-slate-900 bg-white text-[11px] font-medium"
                />
              </div>
            </div>
            {/* Tự động xử lý lưới Cột x Hàng theo form sheet chuẩn */}
            <div className="p-2.5 rounded-xl border-2 border-slate-900 bg-emerald-50 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-black text-emerald-950">
                  ✨ Tự nhận diện lưới: {newTreeCols} cột × {newTreeRows} hàng ({newTreeCols * newTreeRows} frames)
                </span>
                <button
                  type="button"
                  onClick={() => setShowManualGrid(prev => !prev)}
                  className="text-[10px] font-black text-slate-700 underline cursor-pointer"
                >
                  {showManualGrid ? 'Ẩn chỉnh tay' : 'Chỉnh tay'}
                </button>
              </div>

              {newTreePreviewUrl && (
                <div className="flex items-center gap-2.5 bg-white/80 rounded-lg p-2 border border-emerald-300">
                  <img
                    src={newTreePreviewUrl}
                    alt="Xem trước sheet cây"
                    className="w-12 h-12 object-contain rounded border border-slate-300"
                    style={{ imageRendering: 'pixelated' }}
                  />
                  <div className="text-[10px] font-semibold text-slate-600">
                    Hệ thống tự cắt theo lưới <strong>{newTreeCols}×{newTreeRows}</strong> và đồng bộ chuyển động với {newTreeFps} FPS.
                  </div>
                </div>
              )}

              {showManualGrid && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div>
                    <label className="block text-[10px] font-black text-slate-700 mb-1">Cột (Cols)</label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={newTreeCols}
                      onChange={e => setNewTreeCols(Math.max(1, Number(e.target.value) || 4))}
                      className="w-full px-2 py-1.5 rounded-lg border-2 border-slate-900 bg-white text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black text-slate-700 mb-1">Hàng (Rows)</label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={newTreeRows}
                      onChange={e => setNewTreeRows(Math.max(1, Number(e.target.value) || 4))}
                      className="w-full px-2 py-1.5 rounded-lg border-2 border-slate-900 bg-white text-xs font-bold"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-black text-slate-700 mb-1">Tốc độ (FPS)</label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={newTreeFps}
                  onChange={e => setNewTreeFps(Math.max(1, Number(e.target.value) || 8))}
                  className="w-full px-2.5 py-1.5 rounded-lg border-2 border-slate-900 bg-white text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[10px] font-black text-slate-700 mb-1">Số móc treo tối đa</label>
                <input
                  type="number"
                  min={4}
                  max={20}
                  value={newTreeSlots}
                  onChange={e => setNewTreeSlots(Math.max(4, Math.min(20, Number(e.target.value) || 20)))}
                  className="w-full px-2.5 py-1.5 rounded-lg border-2 border-slate-900 bg-white text-xs font-bold"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-[11px] font-bold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={newTreeRemoveBg}
                onChange={e => setNewTreeRemoveBg(e.target.checked)}
                className="w-4 h-4 accent-emerald-500 rounded cursor-pointer"
              />
              <span>Tự động xóa nền đen / trắng thành trong suốt</span>
            </label>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs border-2 border-slate-900 shadow-[0_3px_0_#0f172a] cursor-pointer"
            >
              + Thêm Loại Cây Mới
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 pixel-box rounded-2xl p-5 space-y-3.5">
          <div className="flex items-center justify-between border-b-2 border-slate-900/10 pb-2.5">
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-900">
              Danh Sách Loại Cây ({treeTypes.length})
            </h4>
            <span className="text-[11px] font-bold text-slate-500">
              Đang bật: {treeTypes.filter(t => t.isActive).length} loại
            </span>
          </div>

          <div className="space-y-2.5">
            {treeTypes.map(tree => {
              const isSysDefault = tree.id === defaultTreeTypeId;
              return (
                <div
                  key={tree.id}
                  className={`p-3 rounded-xl border-2 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 ${
                    tree.isActive ? 'bg-white border-slate-900' : 'bg-slate-100 border-slate-300 opacity-75'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-12 h-12 rounded-xl border-2 border-slate-900 bg-emerald-50 flex items-center justify-center overflow-hidden shrink-0">
                      <img
                        src={resolveAssetUrl(tree.spriteSheetUrl)}
                        alt={tree.name}
                        className="w-10 h-10 object-contain"
                        style={{ imageRendering: 'pixelated' }}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-black text-slate-900 truncate">{tree.name}</span>
                        {isSysDefault && (
                          <span className="px-1.5 py-0.5 rounded-full bg-amber-300 border border-slate-900 text-[9px] font-black text-slate-950">
                            MẶC ĐỊNH
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">{tree.description || tree.spriteSheetUrl}</div>
                      <div className="text-[10px] font-bold text-slate-600 mt-0.5">
                        Lưới {tree.columns}×{tree.rows} • {tree.fps} FPS • Tối đa {tree.slotCount} móc treo
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {!isSysDefault && tree.isActive && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSetDefaultTree(tree)}
                        className="px-2.5 py-1.5 rounded-lg border-2 border-slate-900 bg-amber-100 hover:bg-amber-200 text-[10px] font-black text-slate-900 cursor-pointer"
                        title="Đặt làm loại cây mặc định cho các phòng"
                      >
                        <CheckCircle size={12} className="inline mr-1" />
                        Đặt mặc định
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleToggleTreeActive(tree)}
                      className={`px-2.5 py-1.5 rounded-lg border-2 border-slate-900 text-[10px] font-black cursor-pointer flex items-center gap-1 ${
                        tree.isActive
                          ? 'bg-emerald-300 hover:bg-emerald-200 text-slate-950'
                          : 'bg-white hover:bg-slate-200 text-slate-700'
                      }`}
                    >
                      {tree.isActive ? <Eye size={12} /> : <EyeOff size={12} />}
                      {tree.isActive ? 'Đang bật' : 'Đang tắt'}
                    </button>
                    {!tree.isDefault && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDeleteTree(tree)}
                        className="p-1.5 rounded-lg border-2 border-slate-900 bg-rose-100 hover:bg-rose-200 text-rose-700 cursor-pointer"
                        title="Xóa loại cây"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 3. QUẢN LÝ ĐỒ TREO MỚI TRÊN CÂY */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 pixel-box rounded-2xl p-5 space-y-3.5 h-fit">
          <div className="flex items-center gap-2 border-b-2 border-slate-900/10 pb-2.5">
            <Sparkles size={16} className="text-amber-500" />
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-900">Thêm Đồ Treo Cây Mới</h4>
          </div>
          <form onSubmit={e => void handleCreateOrnament(e)} className="space-y-3">
            <div>
              <label className="block text-[11px] font-black text-slate-800 mb-1">Tên đồ treo *</label>
              <input
                type="text"
                value={newOrnLabel}
                onChange={e => setNewOrnLabel(e.target.value)}
                placeholder="VD: Chuông Vàng / Đèn Lồng / Ngôi Sao"
                className="w-full px-3 py-2 rounded-xl border-2 border-slate-900 bg-white text-xs font-bold"
                required
              />
            </div>
            <div>
              <label className="block text-[11px] font-black text-slate-800 mb-1">Ảnh đồ treo (nền trong suốt) *</label>
              <label className="flex items-center justify-center gap-2 px-3 py-2 rounded-xl border-2 border-dashed border-slate-900 bg-amber-50 hover:bg-amber-100 text-xs font-black text-slate-900 cursor-pointer mb-2">
                <Upload size={14} />
                <span>{newOrnFile ? newOrnFile.name : 'Chọn file ảnh PNG / SVG / GIF'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                  onChange={e => setNewOrnFile(e.target.files?.[0] || null)}
                  className="hidden"
                />
              </label>
              <input
                type="text"
                value={newOrnUrl}
                onChange={e => setNewOrnUrl(e.target.value)}
                placeholder="Hoặc dán URL ảnh (/sprites/garden/...)"
                className="w-full px-3 py-1.5 rounded-xl border-2 border-slate-300 focus:border-slate-900 bg-white text-[11px] font-medium"
              />
            </div>
            <label className="flex items-center gap-2 text-[11px] font-bold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={newOrnRemoveBg}
                onChange={e => setNewOrnRemoveBg(e.target.checked)}
                className="w-4 h-4 accent-amber-500 rounded cursor-pointer"
              />
              <span>Tự động xóa nền đen / trắng thành trong suốt</span>
            </label>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-[#2d364c] hover:bg-[#424f6d] text-amber-300 font-black text-xs border-2 border-slate-900 shadow-[0_3px_0_#0f172a] cursor-pointer"
            >
              + Thêm Đồ Treo Mới
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 pixel-box rounded-2xl p-5 space-y-3.5">
          <div className="flex items-center justify-between border-b-2 border-slate-900/10 pb-2.5">
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-900">
              Danh Sách Đồ Treo ({ornaments.length})
            </h4>
            <span className="text-[11px] font-bold text-slate-500">
              Đang bật: {ornaments.filter(o => o.isActive).length} mẫu
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {ornaments.map(item => (
              <div
                key={item.id}
                className={`p-2.5 rounded-xl border-2 flex items-center justify-between gap-2 ${
                  item.isActive ? 'bg-white border-slate-900' : 'bg-slate-100 border-slate-300 opacity-75'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-lg border-2 border-slate-900 bg-amber-50 flex items-center justify-center shrink-0">
                    <img
                      src={resolveAssetUrl(item.imageUrl)}
                      alt={item.label}
                      className="w-6 h-6 object-contain"
                      style={{ imageRendering: 'pixelated' }}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-black text-slate-900 truncate">{item.label}</div>
                    <div className="text-[10px] font-mono text-slate-500 truncate">{item.id}</div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleToggleOrnament(item)}
                    className={`px-2 py-1 rounded-lg border-2 border-slate-900 text-[10px] font-black cursor-pointer ${
                      item.isActive
                        ? 'bg-emerald-300 hover:bg-emerald-200 text-slate-950'
                        : 'bg-white hover:bg-slate-200 text-slate-700'
                    }`}
                  >
                    {item.isActive ? 'Bật' : 'Tắt'}
                  </button>
                  {!item.isDefault && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDeleteOrnament(item)}
                      className="p-1 rounded-lg border-2 border-slate-900 bg-rose-100 hover:bg-rose-200 text-rose-700 cursor-pointer"
                      title="Xóa đồ treo"
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
