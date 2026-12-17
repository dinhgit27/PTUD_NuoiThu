import React, { useState, useEffect, useRef, useCallback } from 'react';
import { PixelPetCanvas } from './PixelPetCanvas';
import { PixelArtBackground, getBackgroundFrameStyle } from './PixelArtBackground';
import { BackgroundThumb } from './BackgroundThumb';
import { ChristmasTreeCanvas, ORNAMENT_OPTIONS, ornamentImageUrl } from './ChristmasTreeCanvas';
import { PixelHeartBurst, PixelRainCloud } from './PixelFx';
import {
  SharedGardenData,
  GardenBackground,
  GardenTreeOrnament,
  OrnamentStyle,
  UserPet,
  User,
  PublicRoom,
  RoomCategoryInfo,
  CoreRoomTopicId,
  RoomMemberRole
} from '../types';
import { api } from '../services/api';
import { getSocket } from '../services/socket';
import {
  TreePine,
  Image as ImageIcon,
  Users,
  RefreshCw,
  Copy,
  Check,
  Send,
  MessageSquare,
  LogOut,
  Camera,
  Music,
  Maximize2,
  Droplets,
  Heart,
  Clock,
  MessageCircle,
  ThumbsUp,
  Flame,
  PlusCircle,
  Sparkles,
  Crown,
  Search,
  KeyRound,
  LayoutGrid,
  Lock,
  Unlock,
  Eye,
  EyeOff,
  Shield,
  UserMinus,
  Settings,
  AlertTriangle,
  X,
  Home
} from 'lucide-react';

const DEFAULT_ROOM_CATEGORIES: RoomCategoryInfo[] = [
  {
    id: 'WORK',
    label: 'Làm việc',
    icon: '💼',
    description: 'Tập trung làm việc, chạy deadline, coding & năng suất công sở'
  },
  {
    id: 'STUDY',
    label: 'Học tập',
    icon: '📚',
    description: 'Tự học, đọc sách, ôn thi & nghiên cứu tài liệu yên tĩnh'
  },
  {
    id: 'CHILL',
    label: 'Thư giãn',
    icon: '☕',
    description: 'Nghe nhạc Lofi, nghỉ ngơi xả stress & thưởng trà chiều'
  },
  {
    id: 'CREATIVE',
    label: 'Sáng tạo',
    icon: '🎨',
    description: 'Thiết kế, lên ý tưởng, nghệ thuật Pixel & sáng tạo nội dung'
  },
  {
    id: 'SOCIAL',
    label: 'Giao lưu',
    icon: '💬',
    description: 'Trò chuyện vui vẻ, kết bạn đồng nghiệp & khoe thú cưng'
  }
];

const LIKE_REQUIRED_SECONDS = 5 * 60;

function formatCountdown(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

interface DepartmentMember {
  id: string;
  email: string;
  fullName: string;
  role: string;
  roomRole?: 'OWNER' | 'DEPUTY' | 'MEMBER' | 'VISITOR';
  avatarUrl?: string;
  userPet?: {
    name: string;
    level: number;
    currentState: string;
    petType?: { name: string; previewUrl: string };
  };
}

interface RoomMessage {
  id: string;
  deptId?: string;
  senderId?: string;
  senderName?: string;
  petName?: string;
  content: string;
  createdAt: string;
}

interface PasswordPromptState {
  deptId?: string;
  inviteCode?: string;
  roomName: string;
  intent: 'JOIN' | 'VISIT';
}

interface DissolveConfirmState {
  kind: 'LEAVE_OWNED' | 'SWITCH_MAIN' | 'CREATE_NEW';
  ownedRoomId: string;
  ownedRoomName: string;
  targetRoom?: PublicRoom;
  targetInviteCode?: string;
  targetPassword?: string;
}

interface SharedGardenProps {
  currentUserPet?: UserPet;
  onRefreshPet?: () => void;
  canChangeBackground?: boolean;
  currentUser?: User | null;
  onMembershipChange?: () => Promise<void>;
  onOpenFriends?: () => void;
  isBgmPlaying?: boolean;
  onToggleBgm?: () => void;
}

export const SharedGarden: React.FC<SharedGardenProps> = ({
  onRefreshPet,
  canChangeBackground = true,
  currentUser,
  onMembershipChange,
  onOpenFriends,
  isBgmPlaying = false,
  onToggleBgm
}) => {
  // Active sub-view: 'LOBBY' (Sảnh danh sách 5 phòng hệ thống + phòng cá nhân) or a specific room deptId
  const [activeViewTab, setActiveViewTab] = useState<string>(() =>
    currentUser?.department?.id ? currentUser.department.id : 'LOBBY'
  );

  // Multi-room tracking from backend (1 Main Room + N Simultaneously Visited Rooms)
  const [mainRoomSummary, setMainRoomSummary] = useState<PublicRoom | null>(null);
  const [visitingRooms, setVisitingRooms] = useState<PublicRoom[]>([]);
  const [totalAllRooms, setTotalAllRooms] = useState<number>(5);

  // Active viewed room data
  const [gardenData, setGardenData] = useState<SharedGardenData | null>(null);
  const [backgrounds, setBackgrounds] = useState<GardenBackground[]>([]);
  const [members, setMembers] = useState<DepartmentMember[]>([]);
  const [visitors, setVisitors] = useState<DepartmentMember[]>([]);
  const [roomMessages, setRoomMessages] = useState<RoomMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  const [isLoadingRoom, setIsLoadingRoom] = useState(false);
  const [selectedPetToGift, setSelectedPetToGift] = useState<any | null>(null);
  const [giftMessage, setGiftMessage] = useState('Cố lên nhé đồng nghiệp ơi!');
  const [showBgSelector, setShowBgSelector] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  // Lobby Directory & Filter States
  const [publicRooms, setPublicRooms] = useState<PublicRoom[]>([]);
  const [categories, setCategories] = useState<RoomCategoryInfo[]>(DEFAULT_ROOM_CATEGORIES);
  const [selectedTopicFilter, setSelectedTopicFilter] = useState<CoreRoomTopicId | 'ALL'>('ALL');
  const [roomSearchQuery, setRoomSearchQuery] = useState('');
  const [isLoadingRooms, setIsLoadingRooms] = useState(false);

  // Quick Code Join / Visit
  const [joinInviteCode, setJoinInviteCode] = useState('');

  // Create Personal Room Modal States
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newDeptName, setNewDeptName] = useState('');
  const [newDeptTopic, setNewDeptTopic] = useState<CoreRoomTopicId>('WORK');
  const [newDeptUsePassword, setNewDeptUsePassword] = useState(false);
  const [newDeptPassword, setNewDeptPassword] = useState('');
  const [showNewPasswordText, setShowNewPasswordText] = useState(false);

  // Password Prompt Modal States
  const [passwordPrompt, setPasswordPrompt] = useState<PasswordPromptState | null>(null);
  const [passwordInput, setPasswordInput] = useState('');
  const [showPromptPasswordText, setShowPromptPasswordText] = useState(false);
  const [passwordError, setPasswordError] = useState('');

  // Personal Room Dissolve Confirmation Modal States
  const [dissolveConfirm, setDissolveConfirm] = useState<DissolveConfirmState | null>(null);

  // Owner Room Settings Modal States
  const [showRoomSettingsModal, setShowRoomSettingsModal] = useState(false);
  const [editRoomName, setEditRoomName] = useState('');
  const [editRoomTopic, setEditRoomTopic] = useState<CoreRoomTopicId>('WORK');
  const [editPasswordMode, setEditPasswordMode] = useState<'KEEP' | 'SET' | 'REMOVE'>('KEEP');
  const [editRoomPassword, setEditRoomPassword] = useState('');
  const [editTreeEnabled, setEditTreeEnabled] = useState(true);
  const [editTreeTypeId, setEditTreeTypeId] = useState<string>('');

  // Kick Member Confirmation Modal
  const [confirmKickTarget, setConfirmKickTarget] = useState<DepartmentMember | null>(null);

  // Shared Action Status & Feedback
  const [deptActionError, setDeptActionError] = useState('');
  const [deptActionBusy, setDeptActionBusy] = useState(false);
  const [moderationBusyId, setModerationBusyId] = useState<string | null>(null);

  // Room Like & 5-minute Stay Timer States
  const [secondsInRoom, setSecondsInRoom] = useState<number>(0);
  const [likesCount, setLikesCount] = useState<number>(0);
  const [hasLikedRoom, setHasLikedRoom] = useState<boolean>(false);
  const [isLikingRoom, setIsLikingRoom] = useState<boolean>(false);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  // Shared Interactive Spirit Tree States (Cây Thông Chung)
  const [treeEffect, setTreeEffect] = useState<'NONE' | 'WATERING' | 'HEARTS'>('NONE');
  const [treeActionBusy, setTreeActionBusy] = useState<boolean>(false);
  const [showTreePanel, setShowTreePanel] = useState<boolean>(false);
  const [ornaments, setOrnaments] = useState<GardenTreeOrnament[]>([]);
  const [ornamentSlots, setOrnamentSlots] = useState<number>(8);
  const [selectedOrnamentId, setSelectedOrnamentId] = useState<string | null>(null);
  const [ornamentBusy, setOrnamentBusy] = useState<boolean>(false);
  const [hangSlot, setHangSlot] = useState<number | null>(null);
  const [hangStyle, setHangStyle] = useState<OrnamentStyle>('red');
  const [hangWish, setHangWish] = useState<string>('');
  const [hangError, setHangError] = useState<string>('');
  const [liveLogs, setLiveLogs] = useState<Array<{ id: string; icon: string; text: string; time: string }>>([]);

  const chatContainerRef = useRef<HTMLDivElement>(null);
  const gardenStageRef = useRef<HTMLDivElement>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const treeEffectTimerRef = useRef<number | null>(null);
  const copiedTimerRef = useRef<number | null>(null);
  const prevMainDeptIdRef = useRef<string | null | undefined>(currentUser?.department?.id);

  const showBanner = useCallback((msg: string, durationMs = 4800) => {
    setBannerMsg(msg);
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
    }
    bannerTimerRef.current = window.setTimeout(() => {
      setBannerMsg(null);
      bannerTimerRef.current = null;
    }, durationMs);
  }, []);

  const triggerTreeEffect = useCallback((effect: 'WATERING' | 'HEARTS', durationMs = 2600) => {
    setTreeEffect(effect);
    if (treeEffectTimerRef.current !== null) {
      window.clearTimeout(treeEffectTimerRef.current);
    }
    treeEffectTimerRef.current = window.setTimeout(() => {
      setTreeEffect('NONE');
      treeEffectTimerRef.current = null;
    }, durationMs);
  }, []);

  const markCodeCopied = () => {
    setCopiedCode(true);
    if (copiedTimerRef.current !== null) {
      window.clearTimeout(copiedTimerRef.current);
    }
    copiedTimerRef.current = window.setTimeout(() => {
      setCopiedCode(false);
      copiedTimerRef.current = null;
    }, 2000);
  };

  useEffect(() => {
    return () => {
      if (bannerTimerRef.current !== null) window.clearTimeout(bannerTimerRef.current);
      if (treeEffectTimerRef.current !== null) window.clearTimeout(treeEffectTimerRef.current);
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    };
  }, []);

  // Sync active tab when user's official main room changes externally (e.g. Voice command "vào phòng chủ đề làm việc")
  useEffect(() => {
    const nextMainId = currentUser?.department?.id;
    if (nextMainId && nextMainId !== prevMainDeptIdRef.current) {
      setActiveViewTab(nextMainId);
    }
    prevMainDeptIdRef.current = nextMainId;
  }, [currentUser?.department?.id]);

  const fetchPublicRooms = useCallback(
    async (topic?: CoreRoomTopicId | 'ALL') => {
      try {
        setIsLoadingRooms(true);
        const res = await api.getPublicDepartments(topic ?? selectedTopicFilter);
        if (Array.isArray(res.data?.categories) && res.data.categories.length > 0) {
          setCategories(res.data.categories);
        }
        setPublicRooms(res.data?.rooms || []);
        if (typeof res.data?.totalAllRooms === 'number') {
          setTotalAllRooms(res.data.totalAllRooms);
        }
        setMainRoomSummary(res.data?.mainRoom || null);
        setVisitingRooms(res.data?.visitingRooms || []);
      } catch (err) {
        console.error('Failed to load public rooms:', err);
      } finally {
        setIsLoadingRooms(false);
      }
    },
    [selectedTopicFilter]
  );

  const fetchRoomWorkspace = useCallback(
    async (targetDeptId: string, silent = false) => {
      if (!targetDeptId || targetDeptId === 'LOBBY') return;
      try {
        if (!silent) setIsLoadingRoom(true);
        const [gardenRes, membersRes, messagesRes] = await Promise.all([
          api.getGarden(targetDeptId),
          api.getDepartmentMembers(targetDeptId),
          api.getDepartmentMessages(targetDeptId)
        ]);

        const data: SharedGardenData = gardenRes.data;
        setGardenData(data);
        setLikesCount(data.likesCount ?? 0);
        setHasLikedRoom(Boolean(data.hasLiked));
        setSecondsInRoom(data.elapsedSeconds ?? 0);
        setOrnaments(data.ornaments ?? []);
        setOrnamentSlots(data.ornamentSlots ?? 8);
        setMembers(membersRes.data?.members || []);
        setVisitors(membersRes.data?.visitors || []);
        setRoomMessages(messagesRes.data || []);

        if (!data.isVisitor) {
          api
            .getGardenBackgrounds()
            .then(bgRes => setBackgrounds(bgRes.data || []))
            .catch(() => {});
        }
      } catch (err: any) {
        const status = err?.response?.status;
        if (err?.response?.data?.requiresPassword) {
          setPasswordError('');
          setPasswordInput('');
          setPasswordPrompt({
            deptId: targetDeptId,
            roomName: err?.response?.data?.roomName || 'Phòng riêng tư',
            intent: 'VISIT'
          });
          setActiveViewTab('LOBBY');
        } else if (status === 404) {
          showBanner('⚠️ Phòng này không còn tồn tại hoặc Chủ phòng đã giải tán.');
          setVisitingRooms(prev => prev.filter(r => r.id !== targetDeptId));
          setActiveViewTab(currentUser?.department?.id && currentUser.department.id !== targetDeptId ? currentUser.department.id : 'LOBBY');
          void fetchPublicRooms(selectedTopicFilter);
        }
      } finally {
        if (!silent) setIsLoadingRoom(false);
      }
    },
    [currentUser?.department?.id, fetchPublicRooms, selectedTopicFilter, showBanner]
  );

  useEffect(() => {
    void fetchPublicRooms(selectedTopicFilter);
  }, [fetchPublicRooms, selectedTopicFilter]);

  const activeRoomId = activeViewTab !== 'LOBBY' ? activeViewTab : null;

  useEffect(() => {
    if (!activeRoomId) return;
    setSelectedOrnamentId(null);
    setShowTreePanel(false);
    void fetchRoomWorkspace(activeRoomId);
  }, [activeRoomId, fetchRoomWorkspace]);

  // Real-time Socket.IO events for the currently viewed room AND personal kick/dissolve notifications
  useEffect(() => {
    const socket = getSocket();
    if (activeRoomId) {
      socket.emit('join_garden', activeRoomId);
    }

    const handlePetUpdated = (data: any) => {
      setGardenData(prev => {
        if (!prev || (data.deptId && data.deptId !== prev.departmentId)) return prev;
        return {
          ...prev,
          pets: prev.pets.map(p => (p.id === data.petId ? { ...p, currentState: data.state } : p))
        };
      });
    };

    const handleRoomMessage = (msg: RoomMessage) => {
      if (msg.deptId && activeRoomId && msg.deptId !== activeRoomId) return;
      setRoomMessages(prev => (prev.some(m => m.id === msg.id) ? prev : [...prev, msg]));
    };

    const handleRoomLiked = (data: { deptId: string; likesCount: number }) => {
      if (activeRoomId && data.deptId === activeRoomId) {
        setLikesCount(data.likesCount);
      }
      setPublicRooms(prev =>
        prev.map(r => (r.id === data.deptId ? { ...r, likesCount: data.likesCount } : r))
      );
    };

    const handleTreeInteraction = (data: {
      type: 'WATER' | 'HEART' | 'GIFT';
      userId: string;
      userName?: string;
      gardenExp: number;
      gardenLevel: number;
    }) => {
      setGardenData(prev => {
        if (!prev) return prev;
        const expNeeded = data.gardenLevel * 1000;
        return {
          ...prev,
          gardenExp: data.gardenExp,
          gardenLevel: data.gardenLevel,
          expNeededForNextLevel: expNeeded,
          expProgress: Math.min(100, Math.round((data.gardenExp / expNeeded) * 100))
        };
      });
      triggerTreeEffect(data.type === 'WATER' ? 'WATERING' : 'HEARTS', 2600);
      const actor = data.userName || 'Một thành viên';
      const actionDesc =
        data.type === 'WATER'
          ? `${actor} vừa tưới nước chăm sóc Cây Thông Chung (+25 EXP)!`
          : data.type === 'HEART'
          ? `${actor} vừa thả tim chúc phúc Cây Thông Chung (+15 EXP)!`
          : `${actor} vừa tặng quà đồng nghiệp (+20 EXP)!`;
      setLiveLogs(prev => [
        {
          id: `tree-${Date.now()}-${Math.random()}`,
          icon: data.type === 'WATER' ? '💧' : data.type === 'HEART' ? '💖' : '🎁',
          text: actionDesc,
          time: 'Vừa xong'
        },
        ...prev.slice(0, 8)
      ]);
    };

    const handleOrnamentsUpdated = (data: {
      action: 'ADDED' | 'REMOVED' | 'BLESSED';
      actorId: string;
      actorName?: string;
    }) => {
      if (activeRoomId) {
        void fetchRoomWorkspace(activeRoomId, true);
      }
      if (data.actorId === currentUser?.id) return;
      const actor = data.actorName || 'Một thành viên';
      const text =
        data.action === 'ADDED'
          ? `${actor} vừa treo quả cầu lời chúc lên Cây Thông Chung!`
          : data.action === 'BLESSED'
          ? `${actor} vừa thả tim chúc phúc cho một quả cầu trên cây!`
          : `${actor} vừa gỡ một quả cầu khỏi cây.`;
      setLiveLogs(prev => [
        {
          id: `orn-${Date.now()}-${Math.random()}`,
          icon: data.action === 'BLESSED' ? '💖' : '🎄',
          text,
          time: 'Vừa xong'
        },
        ...prev.slice(0, 8)
      ]);
    };

    const handlePresenceOrRoleUpdated = (data: { deptId?: string; targetUserId?: string; targetName?: string; role?: string }) => {
      if (activeRoomId && (!data?.deptId || data.deptId === activeRoomId)) {
        void fetchRoomWorkspace(activeRoomId, true);
      }
      void fetchPublicRooms(selectedTopicFilter);
      if (data?.role && data?.targetName) {
        const roleLabel = data.role === 'DEPUTY' ? '🛡️ Phó phòng' : '🌱 Thành viên';
        setLiveLogs(prev => [
          {
            id: `role-${Date.now()}-${Math.random()}`,
            icon: '🛡️',
            text: `${data.targetName} đã được cập nhật vai trò: ${roleLabel}.`,
            time: 'Vừa xong'
          },
          ...prev.slice(0, 8)
        ]);
      }
    };

    const handleRoomSettingsUpdated = (data: { deptId: string }) => {
      if (activeRoomId === data.deptId) {
        void fetchRoomWorkspace(data.deptId, true);
      }
      void fetchPublicRooms(selectedTopicFilter);
    };

    const handleRoomDissolved = (data: { deptId: string; roomName?: string; message?: string }) => {
      showBanner(`⚠️ ${data.message || `Phòng cá nhân "${data.roomName || ''}" đã giải tán do Chủ phòng rời đi.`}`, 6500);
      setVisitingRooms(prev => prev.filter(r => r.id !== data.deptId));
      if (currentUser?.department?.id === data.deptId && onMembershipChange) {
        void onMembershipChange();
      }
      if (activeRoomId === data.deptId) {
        setGardenData(null);
        setActiveViewTab('LOBBY');
      }
      void fetchPublicRooms(selectedTopicFilter);
    };

    const handleMemberKicked = (data: {
      deptId: string;
      roomName?: string;
      targetUserId: string;
      targetName?: string;
      byName?: string;
    }) => {
      if (data.targetUserId === currentUser?.id) {
        showBanner(
          `🚫 Bạn đã được ${data.byName || 'Quản trị phòng'} mời rời khỏi phòng "${data.roomName || ''}".`,
          6500
        );
        socket.emit('leave_garden', data.deptId);
        setVisitingRooms(prev => prev.filter(r => r.id !== data.deptId));
        if (onMembershipChange) void onMembershipChange();
        if (activeRoomId === data.deptId) {
          setGardenData(null);
          setActiveViewTab('LOBBY');
        }
        void fetchPublicRooms(selectedTopicFilter);
      } else if (activeRoomId === data.deptId) {
        void fetchRoomWorkspace(data.deptId, true);
        setLiveLogs(prev => [
          {
            id: `kick-${Date.now()}`,
            icon: '🚫',
            text: `${data.targetName || 'Một người dùng'} đã được mời rời phòng.`,
            time: 'Vừa xong'
          },
          ...prev.slice(0, 8)
        ]);
      }
    };

    const handleTreeConfigUpdated = () => {
      if (activeRoomId) {
        void fetchRoomWorkspace(activeRoomId, true);
      }
    };

    socket.on('pet_updated', handlePetUpdated);
    socket.on('room_chat_message', handleRoomMessage);
    socket.on('room_liked', handleRoomLiked);
    socket.on('garden_tree_interaction', handleTreeInteraction);
    socket.on('garden_tree_ornaments_updated', handleOrnamentsUpdated);
    socket.on('garden_tree_config_updated', handleTreeConfigUpdated);
    socket.on('room_presence_updated', handlePresenceOrRoleUpdated);
    socket.on('room_role_updated', handlePresenceOrRoleUpdated);
    socket.on('room_settings_updated', handleRoomSettingsUpdated);
    socket.on('room_dissolved', handleRoomDissolved);
    socket.on('room_member_kicked', handleMemberKicked);

    return () => {
      socket.off('pet_updated', handlePetUpdated);
      socket.off('room_chat_message', handleRoomMessage);
      socket.off('room_liked', handleRoomLiked);
      socket.off('garden_tree_interaction', handleTreeInteraction);
      socket.off('garden_tree_ornaments_updated', handleOrnamentsUpdated);
      socket.off('garden_tree_config_updated', handleTreeConfigUpdated);
      socket.off('room_presence_updated', handlePresenceOrRoleUpdated);
      socket.off('room_role_updated', handlePresenceOrRoleUpdated);
      socket.off('room_settings_updated', handleRoomSettingsUpdated);
      socket.off('room_dissolved', handleRoomDissolved);
      socket.off('room_member_kicked', handleMemberKicked);
    };
  }, [
    activeRoomId,
    currentUser?.department?.id,
    currentUser?.id,
    fetchPublicRooms,
    fetchRoomWorkspace,
    onMembershipChange,
    selectedTopicFilter,
    showBanner,
    triggerTreeEffect
  ]);

  // Stay timer runs when viewing user's Official Main Room
  useEffect(() => {
    if (!activeRoomId || gardenData?.isVisitor) return;
    const interval = window.setInterval(() => {
      setSecondsInRoom(prev => prev + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [activeRoomId, gardenData?.isVisitor]);

  useEffect(() => {
    chatContainerRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [roomMessages]);

  // Check if current user owns an active Personal Room right now
  const myOwnedPersonalRoom =
    mainRoomSummary && !mainRoomSummary.isSystemRoom && mainRoomSummary.ownerId === currentUser?.id
      ? mainRoomSummary
      : gardenData && !gardenData.isSystemRoom && gardenData.ownerId === currentUser?.id
      ? { id: gardenData.departmentId, name: gardenData.departmentName }
      : null;

  // ============================================================================
  // ROOM ENTRY, MULTI-ROOM VISIT, CREATE, LEAVE & DISSOLVE HANDLERS
  // ============================================================================
  const executeVisitRoom = async (params: { deptId?: string; inviteCode?: string; password?: string; roomName?: string }) => {
    if (deptActionBusy) return;
    setDeptActionBusy(true);
    setDeptActionError('');
    setPasswordError('');
    try {
      const res = await api.visitDepartment({
        deptId: params.deptId,
        inviteCode: params.inviteCode,
        password: params.password
      });
      const targetDept = res.data?.department;
      setPasswordPrompt(null);
      setPasswordInput('');
      setJoinInviteCode('');
      await fetchPublicRooms(selectedTopicFilter);
      if (targetDept?.id) {
        setActiveViewTab(targetDept.id);
      }
      if (res.data?.message) {
        showBanner(res.data.message);
      }
    } catch (err: any) {
      const errData = err?.response?.data;
      if (errData?.requiresPassword) {
        setPasswordPrompt({
          deptId: errData.deptId || params.deptId,
          inviteCode: params.inviteCode,
          roomName: errData.roomName || params.roomName || params.inviteCode || 'Phòng có mật khẩu',
          intent: 'VISIT'
        });
        if (params.password) {
          setPasswordError(errData.error || 'Mật khẩu không chính xác.');
        }
      } else {
        const msg = errData?.error || 'Không thể ghé thăm phòng này.';
        setDeptActionError(msg);
        showBanner(`⚠️ ${msg}`);
      }
    } finally {
      setDeptActionBusy(false);
    }
  };

  const executeJoinMainRoom = async (params: {
    deptId?: string;
    inviteCode?: string;
    password?: string;
    roomName?: string;
    confirmDissolveOwned?: boolean;
  }) => {
    if (deptActionBusy) return;
    setDeptActionBusy(true);
    setDeptActionError('');
    setPasswordError('');
    try {
      const res = await api.joinDepartment(params.inviteCode, params.deptId, {
        password: params.password,
        confirmDissolveOwned: params.confirmDissolveOwned
      });
      const joinedId = res.data?.department?.id || params.deptId;
      setPasswordPrompt(null);
      setPasswordInput('');
      setDissolveConfirm(null);
      setJoinInviteCode('');
      if (onMembershipChange) await onMembershipChange();
      await fetchPublicRooms(selectedTopicFilter);
      if (joinedId) {
        setActiveViewTab(joinedId);
      }
      showBanner(`🌱 Đã tham gia chính thức phòng "${res.data?.department?.name || params.roomName || ''}" — Bạn đã có thể cống hiến EXP!`);
    } catch (err: any) {
      const errData = err?.response?.data;
      if (errData?.requiresPassword) {
        setPasswordPrompt({
          deptId: errData.deptId || params.deptId,
          inviteCode: params.inviteCode,
          roomName: errData.roomName || params.roomName || params.inviteCode || 'Phòng có mật khẩu',
          intent: 'JOIN'
        });
        if (params.password) {
          setPasswordError(errData.error || 'Mật khẩu không chính xác.');
        }
      } else if (errData?.requiresDissolveConfirm) {
        setPasswordPrompt(null);
        setDissolveConfirm({
          kind: 'SWITCH_MAIN',
          ownedRoomId: errData.ownedRoomId,
          ownedRoomName: errData.ownedRoomName || 'Phòng cá nhân của bạn',
          targetRoom: params.deptId
            ? ({ id: params.deptId, name: errData.targetRoomName || params.roomName || 'Phòng mới', inviteCode: params.inviteCode || '' } as PublicRoom)
            : undefined,
          targetInviteCode: params.inviteCode,
          targetPassword: params.password
        });
      } else {
        const msg = errData?.error || 'Không thể tham gia phòng này.';
        setDeptActionError(msg);
        showBanner(`⚠️ ${msg}`);
      }
    } finally {
      setDeptActionBusy(false);
    }
  };

  const handleClickVisitCard = (room: PublicRoom) => {
    if (room.isMainRoom || room.isVisiting) {
      setActiveViewTab(room.id);
      return;
    }
    if (room.hasPassword && room.ownerId !== currentUser?.id) {
      setPasswordError('');
      setPasswordInput('');
      setPasswordPrompt({
        deptId: room.id,
        inviteCode: room.inviteCode,
        roomName: room.name,
        intent: 'VISIT'
      });
      return;
    }
    void executeVisitRoom({ deptId: room.id, inviteCode: room.inviteCode, roomName: room.name });
  };

  const handleClickJoinCard = (room: PublicRoom) => {
    if (room.isMainRoom) {
      setActiveViewTab(room.id);
      return;
    }
    // Check password first if room is locked and not yet unlocked via visit
    if (room.hasPassword && !room.isVisiting && room.ownerId !== currentUser?.id) {
      setPasswordError('');
      setPasswordInput('');
      setPasswordPrompt({
        deptId: room.id,
        inviteCode: room.inviteCode,
        roomName: room.name,
        intent: 'JOIN'
      });
      return;
    }
    // Check if user currently owns a personal room -> ask confirmation or offer Visit instead
    if (myOwnedPersonalRoom && myOwnedPersonalRoom.id !== room.id) {
      setDissolveConfirm({
        kind: 'SWITCH_MAIN',
        ownedRoomId: myOwnedPersonalRoom.id,
        ownedRoomName: myOwnedPersonalRoom.name,
        targetRoom: room
      });
      return;
    }
    void executeJoinMainRoom({ deptId: room.id, inviteCode: room.inviteCode, roomName: room.name });
  };

  const handleCloseVisitTab = async (deptId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    try {
      await api.unvisitDepartment(deptId);
      getSocket().emit('leave_garden', deptId);
      const remainingVisits = visitingRooms.filter(r => r.id !== deptId);
      setVisitingRooms(remainingVisits);
      if (activeViewTab === deptId) {
        if (mainRoomSummary?.id) setActiveViewTab(mainRoomSummary.id);
        else if (remainingVisits.length > 0) setActiveViewTab(remainingVisits[0].id);
        else setActiveViewTab('LOBBY');
      }
      void fetchPublicRooms(selectedTopicFilter);
    } catch {
      showBanner('⚠️ Không thể đóng tab phòng đang thăm.');
    }
  };

  const handleCreatePersonalRoom = async (e?: React.FormEvent, confirmDissolveCurrent = false) => {
    if (e) e.preventDefault();
    if (deptActionBusy) return;

    const selectedCat = categories.find(c => c.id === newDeptTopic) || DEFAULT_ROOM_CATEGORIES[0];
    const roomName = newDeptName.trim() || `Phòng ${selectedCat.label} của ${currentUser?.fullName || 'Tôi'}`;
    const cleanPassword = newDeptUsePassword ? newDeptPassword.trim() : '';

    if (newDeptUsePassword && cleanPassword.length < 3) {
      setDeptActionError('Mật khẩu phòng cần có ít nhất 3 ký tự.');
      return;
    }

    if (myOwnedPersonalRoom && !confirmDissolveCurrent) {
      setDissolveConfirm({
        kind: 'CREATE_NEW',
        ownedRoomId: myOwnedPersonalRoom.id,
        ownedRoomName: myOwnedPersonalRoom.name
      });
      return;
    }

    setDeptActionBusy(true);
    setDeptActionError('');
    try {
      const res = await api.createDepartment({
        name: roomName,
        themeId: newDeptTopic,
        password: cleanPassword || undefined,
        isPersonal: true,
        confirmDissolveCurrent
      });
      const createdId = res.data?.department?.id;
      setNewDeptName('');
      setNewDeptPassword('');
      setNewDeptUsePassword(false);
      setShowCreateModal(false);
      setDissolveConfirm(null);
      if (onMembershipChange) await onMembershipChange();
      await fetchPublicRooms(selectedTopicFilter);
      if (createdId) {
        setActiveViewTab(createdId);
      }
      showBanner(
        `👑 Đã tạo phòng cá nhân "${roomName}"${cleanPassword ? ' (🔒 Có mật khẩu)' : ''}! Bạn có toàn quyền quản lý phòng này.`
      );
    } catch (err: any) {
      const errData = err?.response?.data;
      if (errData?.requiresDissolveConfirm) {
        setDissolveConfirm({
          kind: 'CREATE_NEW',
          ownedRoomId: errData.currentRoomId,
          ownedRoomName: errData.currentRoomName || 'Phòng cá nhân hiện tại'
        });
      } else {
        setDeptActionError(errData?.error || 'Không thể tạo phòng cá nhân.');
      }
    } finally {
      setDeptActionBusy(false);
    }
  };

  const handleRequestLeaveCurrentRoom = async () => {
    if (!gardenData) return;
    // Nếu đang ở chế độ Khách thăm -> chỉ đóng tab ghé thăm
    if (gardenData.isVisitor) {
      await handleCloseVisitTab(gardenData.departmentId);
      return;
    }
    // Nếu là Chủ phòng cá nhân (không phải phòng hệ thống) -> hiện modal xác nhận phòng sẽ biến mất!
    if (!gardenData.isSystemRoom && gardenData.myRole === 'OWNER') {
      setDissolveConfirm({
        kind: 'LEAVE_OWNED',
        ownedRoomId: gardenData.departmentId,
        ownedRoomName: gardenData.departmentName
      });
      return;
    }
    // Thành viên thường rời phòng hệ thống hoặc rời phòng cá nhân của người khác
    setDeptActionBusy(true);
    try {
      await api.leaveDepartment({ deptId: gardenData.departmentId });
      getSocket().emit('leave_garden', gardenData.departmentId);
      if (onMembershipChange) await onMembershipChange();
      await fetchPublicRooms(selectedTopicFilter);
      setGardenData(null);
      setActiveViewTab('LOBBY');
      showBanner('👋 Bạn đã rời khỏi phòng chính.');
    } catch (err: any) {
      showBanner(`⚠️ ${err?.response?.data?.error || 'Không thể rời phòng.'}`);
    } finally {
      setDeptActionBusy(false);
    }
  };

  const handleConfirmDissolveOwnedRoom = async () => {
    if (!dissolveConfirm) return;
    if (dissolveConfirm.kind === 'CREATE_NEW') {
      await handleCreatePersonalRoom(undefined, true);
      return;
    }
    if (dissolveConfirm.kind === 'SWITCH_MAIN') {
      await executeJoinMainRoom({
        deptId: dissolveConfirm.targetRoom?.id,
        inviteCode: dissolveConfirm.targetInviteCode || dissolveConfirm.targetRoom?.inviteCode,
        password: dissolveConfirm.targetPassword,
        roomName: dissolveConfirm.targetRoom?.name,
        confirmDissolveOwned: true
      });
      return;
    }
    // LEAVE_OWNED
    setDeptActionBusy(true);
    try {
      const res = await api.leaveDepartment({
        deptId: dissolveConfirm.ownedRoomId,
        confirmDissolve: true
      });
      getSocket().emit('leave_garden', dissolveConfirm.ownedRoomId);
      setDissolveConfirm(null);
      if (onMembershipChange) await onMembershipChange();
      await fetchPublicRooms(selectedTopicFilter);
      setGardenData(null);
      setActiveViewTab('LOBBY');
      showBanner(`🗑️ ${res.data?.message || 'Đã thoát và giải tán phòng cá nhân.'}`);
    } catch (err: any) {
      showBanner(`⚠️ ${err?.response?.data?.error || 'Không thể giải tán phòng.'}`);
    } finally {
      setDeptActionBusy(false);
    }
  };

  // ============================================================================
  // OWNER & DEPUTY MANAGEMENT HANDLERS (PROMOTE DEPUTY, KICK, SETTINGS)
  // ============================================================================
  const handleToggleDeputyRole = async (member: DepartmentMember) => {
    if (!gardenData || moderationBusyId) return;
    const nextRole = member.roomRole === 'DEPUTY' ? 'MEMBER' : 'DEPUTY';
    setModerationBusyId(member.id);
    try {
      const res = await api.assignRoomRole(gardenData.departmentId, member.id, nextRole);
      showBanner(res.data?.message || 'Đã cập nhật chức vụ thành công!');
      await fetchRoomWorkspace(gardenData.departmentId, true);
    } catch (err: any) {
      showBanner(`⚠️ ${err?.response?.data?.error || 'Không thể phân quyền.'}`);
    } finally {
      setModerationBusyId(null);
    }
  };

  const handleConfirmKickMember = async () => {
    if (!gardenData || !confirmKickTarget || moderationBusyId) return;
    setModerationBusyId(confirmKickTarget.id);
    try {
      const res = await api.kickRoomMember(gardenData.departmentId, confirmKickTarget.id);
      showBanner(`🚫 ${res.data?.message || `Đã mời ${confirmKickTarget.fullName} ra khỏi phòng.`}`);
      setConfirmKickTarget(null);
      await fetchRoomWorkspace(gardenData.departmentId, true);
      void fetchPublicRooms(selectedTopicFilter);
    } catch (err: any) {
      showBanner(`⚠️ ${err?.response?.data?.error || 'Không thể đuổi người dùng này.'}`);
    } finally {
      setModerationBusyId(null);
    }
  };

  const openOwnerRoomSettings = () => {
    if (!gardenData) return;
    setEditRoomName(gardenData.departmentName);
    setEditRoomTopic((gardenData.themeId as CoreRoomTopicId) || 'WORK');
    setEditPasswordMode('KEEP');
    setEditRoomPassword('');
    setEditTreeEnabled(gardenData.roomTreeEnabled !== false);
    setEditTreeTypeId(gardenData.activeTreeType?.id || '');
    setShowRoomSettingsModal(true);
  };

  const handleSaveRoomSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gardenData || deptActionBusy) return;
    if (editPasswordMode === 'SET' && editRoomPassword.trim().length < 3) {
      showBanner('⚠️ Mật khẩu mới phải từ 3 ký tự trở lên.');
      return;
    }
    setDeptActionBusy(true);
    try {
      const res = await api.updateRoomSettings(gardenData.departmentId, {
        name: editRoomName.trim() || gardenData.departmentName,
        themeId: editRoomTopic,
        password: editPasswordMode === 'SET' ? editRoomPassword.trim() : undefined,
        removePassword: editPasswordMode === 'REMOVE',
        treeEnabled: editTreeEnabled,
        treeTypeId: editTreeTypeId || null
      });
      setShowRoomSettingsModal(false);
      showBanner(`⚙️ ${res.data?.message || 'Đã lưu cài đặt phòng!'}`);
      await fetchRoomWorkspace(gardenData.departmentId, true);
      void fetchPublicRooms(selectedTopicFilter);
      if (onMembershipChange) void onMembershipChange();
    } catch (err: any) {
      showBanner(`⚠️ ${err?.response?.data?.error || 'Không thể lưu cài đặt phòng.'}`);
    } finally {
      setDeptActionBusy(false);
    }
  };

  // ============================================================================
  // GARDEN CONTRIBUTION HANDLERS (STRICTLY BLOCKED FOR VISITORS)
  // ============================================================================
  const isVisitorMode = Boolean(gardenData?.isVisitor || !gardenData?.canContribute);
  const remainingSecondsToLike = Math.max(0, LIKE_REQUIRED_SECONDS - secondsInRoom);
  const canLikeNow = !isVisitorMode && !hasLikedRoom && remainingSecondsToLike === 0;

  const guardContributionAllowed = (): boolean => {
    if (isVisitorMode) {
      showBanner(
        '👀 Bạn đang ở chế độ Khách thăm phòng nên chỉ được xem, không được cống hiến EXP. Hãy bấm "Tham gia chính thức" nếu muốn cống hiến nhé!'
      );
      return false;
    }
    return true;
  };

  const handleLikeRoom = async () => {
    if (!gardenData || isLikingRoom) return;
    if (!guardContributionAllowed()) return;

    if (hasLikedRoom) {
      showBanner('💖 Bạn đã tặng Like cống hiến cho phòng này rồi.');
      return;
    }
    if (remainingSecondsToLike > 0) {
      showBanner(
        `⏳ Thành viên cần ở trong phòng đủ 5 phút mới được Like! Còn ${formatCountdown(remainingSecondsToLike)} nữa nhé.`
      );
      return;
    }

    setIsLikingRoom(true);
    try {
      const res = await api.likeDepartment(gardenData.departmentId);
      setLikesCount(res.data.likesCount);
      setHasLikedRoom(true);
      showBanner(res.data.message || '🎉 Đã tặng 1 Like (+25 EXP Khu vườn)!');
      void fetchRoomWorkspace(gardenData.departmentId, true);
      void fetchPublicRooms(selectedTopicFilter);
    } catch (err: any) {
      showBanner(`⚠️ ${err?.response?.data?.error || 'Không thể Like phòng.'}`);
    } finally {
      setIsLikingRoom(false);
    }
  };

  const handleWaterGarden = async () => {
    if (!gardenData || treeActionBusy) return;
    if (!guardContributionAllowed()) return;
    setTreeActionBusy(true);
    triggerTreeEffect('WATERING', 2600);
    try {
      const res = await api.waterGarden(gardenData.departmentId);
      showBanner(res.data?.message || '💧 Đã tưới nước cho Cây Thông Chung (+25 EXP Khu vườn)!');
      void fetchRoomWorkspace(gardenData.departmentId, true);
      if (onRefreshPet) onRefreshPet();
    } catch (err: any) {
      showBanner(`⚠️ ${err?.response?.data?.error || 'Không thể tưới cây.'}`);
    } finally {
      setTreeActionBusy(false);
    }
  };

  const handleSendHearts = async () => {
    if (!gardenData || treeActionBusy) return;
    if (!guardContributionAllowed()) return;
    setTreeActionBusy(true);
    triggerTreeEffect('HEARTS', 2600);
    try {
      const res = await api.sendGardenHearts(gardenData.departmentId);
      showBanner(res.data?.message || '💖 Đã thả tim chúc phúc Cây Thông Chung (+15 EXP Khu vườn)!');
      void fetchRoomWorkspace(gardenData.departmentId, true);
      if (onRefreshPet) onRefreshPet();
    } catch (err: any) {
      showBanner(`⚠️ ${err?.response?.data?.error || 'Không thể thả tim.'}`);
    } finally {
      setTreeActionBusy(false);
    }
  };

  const openHangOrnament = (slot: number) => {
    if (!guardContributionAllowed()) return;
    setSelectedOrnamentId(null);
    setShowTreePanel(false);
    setHangError('');
    setHangWish('');
    const activeCatalog = gardenData?.ornamentCatalog?.length ? gardenData.ornamentCatalog : ORNAMENT_OPTIONS;
    if (activeCatalog.length > 0 && !activeCatalog.some(o => o.id === hangStyle)) {
      setHangStyle(activeCatalog[0].id);
    }
    setHangSlot(slot);
  };

  const handleHangOrnament = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gardenData || hangSlot === null || ornamentBusy) return;
    if (!guardContributionAllowed()) return;
    const wish = hangWish.trim();
    if (!wish) {
      setHangError('Hãy nhập lời chúc trước khi treo quả cầu nhé.');
      return;
    }
    setOrnamentBusy(true);
    setHangError('');
    try {
      const res = await api.hangGardenOrnament({
        style: hangStyle,
        slot: hangSlot,
        wish,
        deptId: gardenData.departmentId
      });
      setHangSlot(null);
      triggerTreeEffect('HEARTS', 2200);
      showBanner(res.data?.message || '🎄 Đã treo quả cầu lên Cây Thông Chung!');
      await fetchRoomWorkspace(gardenData.departmentId, true);
      if (onRefreshPet) onRefreshPet();
    } catch (err: any) {
      setHangError(err?.response?.data?.error || 'Không thể treo quả cầu lúc này.');
    } finally {
      setOrnamentBusy(false);
    }
  };

  const handleBlessOrnament = async (ornament: GardenTreeOrnament) => {
    if (!gardenData || ornamentBusy) return;
    if (!guardContributionAllowed()) return;
    setOrnamentBusy(true);
    try {
      const res = await api.blessGardenOrnament(ornament.id, gardenData.departmentId);
      showBanner(res.data?.message || '💖 Đã gửi tim chúc phúc!');
      triggerTreeEffect('HEARTS', 2200);
      await fetchRoomWorkspace(gardenData.departmentId, true);
    } catch (err: any) {
      showBanner(`⚠️ ${err?.response?.data?.error || 'Không thể thả tim.'}`);
    } finally {
      setOrnamentBusy(false);
    }
  };

  const handleRemoveOrnament = async (ornament: GardenTreeOrnament) => {
    if (!gardenData || ornamentBusy) return;
    if (!guardContributionAllowed()) return;
    setOrnamentBusy(true);
    try {
      await api.removeGardenOrnament(ornament.id);
      setSelectedOrnamentId(null);
      await fetchRoomWorkspace(gardenData.departmentId, true);
      showBanner('🎄 Đã gỡ quả cầu khỏi Cây Thông Chung.');
    } catch (err: any) {
      showBanner(`⚠️ ${err?.response?.data?.error || 'Không thể gỡ quả cầu.'}`);
    } finally {
      setOrnamentBusy(false);
    }
  };

  const handleSendGift = async () => {
    if (!gardenData || !selectedPetToGift) return;
    if (!guardContributionAllowed()) return;
    try {
      const res = await api.sendGift({
        receiverId: selectedPetToGift.ownerId,
        itemId: 'item_fish_01',
        message: giftMessage,
        deptId: gardenData.departmentId
      });
      showBanner(`🎁 ${res.data?.message || 'Đã tặng quà thành công (+20 EXP Khu vườn)!'}`);
      setSelectedPetToGift(null);
      void fetchRoomWorkspace(gardenData.departmentId, true);
      if (onRefreshPet) onRefreshPet();
    } catch (err: any) {
      showBanner(`⚠️ ${err?.response?.data?.error || 'Không thể gửi quà.'}`);
    }
  };

  const handleSendRoomMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gardenData || !chatInput.trim() || isSendingMessage) return;
    if (!guardContributionAllowed()) return;
    const content = chatInput.trim();
    setChatInput('');
    setIsSendingMessage(true);
    try {
      const res = await api.sendDepartmentMessage(content, gardenData.departmentId);
      setRoomMessages(prev => (prev.some(m => m.id === res.data.id) ? prev : [...prev, res.data]));
    } catch (err: any) {
      showBanner(`⚠️ ${err?.response?.data?.error || 'Không thể gửi tin nhắn.'}`);
    } finally {
      setIsSendingMessage(false);
    }
  };

  const handleChangeBackground = async (bgId: string) => {
    if (!gardenData) return;
    try {
      const res = await api.setGardenBackground(bgId, gardenData.departmentId);
      setShowBgSelector(false);
      showBanner(res.data?.message || '🖼️ Đã đổi bối cảnh khu vườn!');
      void fetchRoomWorkspace(gardenData.departmentId, true);
    } catch (err: any) {
      showBanner(`⚠️ ${err?.response?.data?.error || 'Không thể đổi bối cảnh.'}`);
    }
  };

  const copyInviteCode = async () => {
    const code = gardenData?.inviteCode;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      markCodeCopied();
    } catch {
      showBanner(`📋 Mã mời phòng là: ${code}`);
    }
  };

  const handleCaptureGardenSnapshot = () => {
    const stageEl = gardenStageRef.current;
    if (!stageEl) return;
    try {
      const rect = stageEl.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));
      const out = document.createElement('canvas');
      out.width = width;
      out.height = height;
      const ctx = out.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, width, height);
      ctx.imageSmoothingEnabled = false;

      stageEl.querySelectorAll('canvas').forEach(c => {
        const cRect = c.getBoundingClientRect();
        if (cRect.width > 0 && cRect.height > 0) {
          try {
            ctx.drawImage(c, cRect.left - rect.left, cRect.top - rect.top, cRect.width, cRect.height);
          } catch {}
        }
      });

      const link = document.createElement('a');
      const code = (gardenData?.inviteCode || 'garden').toLowerCase();
      link.download = `officepet-vuon-${code}.png`;
      link.href = out.toDataURL('image/png');
      link.click();
      showBanner('📸 Đã lưu ảnh khoảnh khắc Khu Vườn Chung về máy!');
    } catch {
      showBanner('⚠️ Trình duyệt không hỗ trợ chụp nhanh ảnh nền hiện tại.');
    }
  };

  // ============================================================================
  // FILTERED ROOM LISTS (5 SYSTEM ROOMS + PERSONAL ROOMS)
  // ============================================================================
  const filteredRooms = publicRooms.filter(room => {
    if (selectedTopicFilter !== 'ALL' && room.themeId !== selectedTopicFilter) return false;
    if (!roomSearchQuery.trim()) return true;
    const q = roomSearchQuery.toLowerCase().trim();
    return (
      room.name.toLowerCase().includes(q) ||
      room.inviteCode.toLowerCase().includes(q) ||
      room.themeLabel.toLowerCase().includes(q) ||
      (room.ownerName || '').toLowerCase().includes(q)
    );
  });

  const systemRooms = filteredRooms.filter(r => r.isSystemRoom);
  const personalRooms = filteredRooms.filter(r => !r.isSystemRoom);

  const renderRoleBadge = (role?: RoomMemberRole, isSystem?: boolean) => {
    if (isSystem && role === 'MEMBER') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-300 text-[10px] font-black">
          🌱 Thành viên
        </span>
      );
    }
    if (role === 'OWNER') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-300 text-slate-950 border border-slate-900 text-[10px] font-black">
          <Crown size={11} className="fill-slate-950" /> Chủ phòng
        </span>
      );
    }
    if (role === 'DEPUTY') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 border border-indigo-300 text-[10px] font-black">
          <Shield size={11} /> Phó phòng
        </span>
      );
    }
    if (role === 'VISITOR') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-100 text-sky-800 border border-sky-300 text-[10px] font-black">
          <Eye size={11} /> Khách thăm
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-300 text-[10px] font-black">
        🌱 Thành viên
      </span>
    );
  };

  const renderRoomCard = (room: PublicRoom) => {
    const isMyMain = Boolean(room.isMainRoom || currentUser?.department?.id === room.id);
    const isMyVisit = !isMyMain && Boolean(room.isVisiting || visitingRooms.some(v => v.id === room.id));
    const isMyOwned = !room.isSystemRoom && room.ownerId === currentUser?.id;

    return (
      <div
        key={room.id}
        className={`rounded-2xl border-2 border-slate-900 overflow-hidden flex flex-col justify-between transition hover:-translate-y-0.5 bg-[#fffcf7] ${
          isMyMain
            ? 'ring-2 ring-emerald-500 shadow-[4px_4px_0px_#0f172a]'
            : isMyVisit
            ? 'ring-2 ring-sky-400 shadow-[3px_3px_0px_#0f172a]'
            : 'shadow-[3px_3px_0px_#0f172a]'
        }`}
      >
        <div>
          {/* Room Banner */}
          <div className="relative h-28 w-full overflow-hidden border-b-2 border-slate-900 bg-slate-900">
            <BackgroundThumb
              imageUrl={room.background?.imageUrl || '/backgrounds/garden_spring.png'}
              thumbnailUrl={room.background?.thumbnailUrl}
              name={room.name}
              animationFrames={room.background?.animationFrames}
              animationFps={room.background?.animationFps}
              animationColumns={room.background?.animationColumns}
              animationRows={room.background?.animationRows}
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/25 to-transparent" />

            {/* Top-left Type / Lock Badges */}
            <div className="absolute top-2 left-2 flex flex-wrap items-center gap-1.5">
              {room.isSystemRoom ? (
                <span className="px-2 py-0.5 rounded-md bg-amber-400 text-slate-950 font-black text-[10px] border border-slate-950 shadow-[1px_1px_0_#000]">
                  🌟 HỆ THỐNG
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-md bg-violet-200 text-slate-950 font-black text-[10px] border border-slate-950 shadow-[1px_1px_0_#000]">
                  🏡 CÁ NHÂN
                </span>
              )}

              {room.hasPassword ? (
                <span className="px-2 py-0.5 rounded-md bg-rose-600 text-white font-black text-[10px] border border-slate-950 flex items-center gap-1">
                  <Lock size={10} /> Mật khẩu
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-md bg-emerald-500/90 text-slate-950 font-black text-[10px] border border-slate-950">
                  Công khai
                </span>
              )}
            </div>

            {/* Top-right Likes */}
            <div className="absolute top-2 right-2 px-2 py-0.5 rounded-lg bg-slate-900/90 text-rose-300 font-black text-[11px] border border-white/20 flex items-center gap-1">
              <Heart size={11} className="fill-rose-500 text-rose-500" />
              <span>{room.likesCount}</span>
            </div>

            {/* Bottom Topic & Code */}
            <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-2">
              <span className="px-2 py-0.5 rounded-md bg-[#2d364c]/95 text-amber-300 font-black text-[10px] border border-amber-400/40">
                {room.themeIcon} {room.themeLabel}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-white/95 text-slate-900 font-mono font-black text-[10px]">
                #{room.inviteCode}
              </span>
            </div>
          </div>

          {/* Room Info Body */}
          <div className="p-3.5 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <h4 className="font-black text-sm text-slate-900 leading-snug line-clamp-1" title={room.name}>
                {room.name}
              </h4>
              {isMyMain && (
                <span className="px-2 py-0.5 bg-emerald-100 text-emerald-900 font-black text-[10px] rounded border border-emerald-400 shrink-0">
                  Phòng chính
                </span>
              )}
              {isMyVisit && (
                <span className="px-2 py-0.5 bg-sky-100 text-sky-900 font-black text-[10px] rounded border border-sky-400 shrink-0">
                  Đang thăm
                </span>
              )}
            </div>

            {!room.isSystemRoom && (
              <div className="text-[11px] text-slate-600 flex items-center gap-1.5">
                <Crown size={12} className="text-amber-600 shrink-0" />
                <span className="truncate">
                  Chủ phòng:{' '}
                  <strong className="text-slate-900">{isMyOwned ? 'Bạn' : room.ownerName || 'Người dùng'}</strong>
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-slate-700">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200">
                <Users size={11} className="text-blue-600" />
                <span>{room.memberCount} thành viên</span>
              </span>
              {(room.visitorCount ?? 0) > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-sky-800">
                  <Eye size={11} />
                  <span>{room.visitorCount} khách</span>
                </span>
              )}
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-900">
                🎄 Lv.{room.gardenLevel}
              </span>
            </div>
          </div>
        </div>

        {/* Two Easy Action Buttons: Visit (Multi-room View) vs Join Official (Contribute) */}
        <div className="px-3.5 pb-3.5 pt-1 grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={deptActionBusy}
            onClick={() => handleClickVisitCard(room)}
            title="Vào xem phòng (có thể mở nhiều phòng cùng lúc mà không rời Phòng chính)"
            className={`py-2 px-2.5 rounded-xl font-black text-[11px] border-2 border-slate-900 shadow-[0_2px_0_#0f172a] active:translate-y-[1px] active:shadow-none transition flex items-center justify-center gap-1 cursor-pointer ${
              isMyVisit
                ? 'bg-sky-300 hover:bg-sky-200 text-slate-950'
                : 'bg-white hover:bg-sky-50 text-slate-800'
            }`}
          >
            <Eye size={13} />
            <span>{isMyMain ? 'Mở xem' : isMyVisit ? 'Mở tab thăm' : 'Ghé thăm'}</span>
          </button>

          <button
            type="button"
            disabled={deptActionBusy}
            onClick={() => handleClickJoinCard(room)}
            title="Tham gia làm Phòng chính duy nhất để cống hiến EXP & trò chuyện"
            className={`py-2 px-2.5 rounded-xl font-black text-[11px] border-2 border-slate-900 shadow-[0_2px_0_#0f172a] active:translate-y-[1px] active:shadow-none transition flex items-center justify-center gap-1 cursor-pointer ${
              isMyMain
                ? 'bg-emerald-400 hover:bg-emerald-300 text-slate-950'
                : 'bg-amber-400 hover:bg-amber-300 text-slate-950'
            }`}
          >
            {room.hasPassword && !isMyMain && !isMyVisit && !isMyOwned ? <Lock size={12} /> : <Home size={12} />}
            <span>{isMyMain ? 'Vào phòng chính' : 'Tham gia'}</span>
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-7xl mx-auto space-y-4 font-sans text-slate-800">
      {/* ===================================================================== */}
      {/* 1. MULTI-ROOM NAVIGATION & QUICK ACTION TOP BAR                       */}
      {/* ===================================================================== */}
      <div className="bg-[#23293a] text-white border-2 border-slate-950 rounded-2xl shadow-[3px_3px_0px_#0f172a] p-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          {/* Tab 0: Sảnh Phòng */}
          <button
            type="button"
            onClick={() => {
              setActiveViewTab('LOBBY');
              void fetchPublicRooms(selectedTopicFilter);
            }}
            className={`px-3 py-2 rounded-xl text-xs font-black border-2 transition flex items-center gap-1.5 cursor-pointer ${
              activeViewTab === 'LOBBY'
                ? 'bg-amber-400 text-slate-950 border-slate-950 shadow-[0_2px_0_#000]'
                : 'bg-[#2d364c] hover:bg-[#3b4764] text-slate-200 border-slate-900'
            }`}
          >
            <LayoutGrid size={14} />
            <span>Sảnh Phòng ({totalAllRooms})</span>
          </button>

          {/* Tab 1: Phòng Chính (Official Contribution Room) */}
          {(mainRoomSummary || currentUser?.department) && (() => {
            const mId = mainRoomSummary?.id || currentUser?.department?.id || '';
            const mName = mainRoomSummary?.name || currentUser?.department?.name || 'Phòng chính';
            const isOwned = Boolean(
              mainRoomSummary && !mainRoomSummary.isSystemRoom && mainRoomSummary.ownerId === currentUser?.id
            );
            const isActive = activeViewTab === mId;
            return (
              <button
                key={mId}
                type="button"
                onClick={() => setActiveViewTab(mId)}
                className={`px-3 py-2 rounded-xl text-xs font-black border-2 transition flex items-center gap-1.5 max-w-[240px] cursor-pointer ${
                  isActive
                    ? 'bg-emerald-400 text-slate-950 border-slate-950 shadow-[0_2px_0_#000]'
                    : 'bg-emerald-950/70 hover:bg-emerald-900/80 text-emerald-200 border-emerald-700/60'
                }`}
                title={`Phòng chính (Được cống hiến EXP): ${mName}`}
              >
                {isOwned ? <Crown size={13} className="shrink-0" /> : <Home size={13} className="shrink-0" />}
                <span className="truncate">{mName}</span>
                <span
                  className={`text-[9px] px-1.5 py-0.2 rounded font-black shrink-0 ${
                    isActive ? 'bg-slate-950/15 text-slate-950' : 'bg-emerald-500/20 text-emerald-300'
                  }`}
                >
                  {isOwned ? 'Chủ phòng' : 'Phòng chính'}
                </span>
              </button>
            );
          })()}

          {/* Tabs 2..N: Các Phòng Đang Ghé Thăm Cùng Lúc (Read-Only Multi-Room Tabs) */}
          {visitingRooms.map(vr => {
            const isActive = activeViewTab === vr.id;
            return (
              <div
                key={vr.id}
                className={`inline-flex items-center rounded-xl border-2 text-xs font-bold transition overflow-hidden ${
                  isActive
                    ? 'bg-sky-300 text-slate-950 border-slate-950 shadow-[0_2px_0_#000]'
                    : 'bg-slate-800 hover:bg-slate-700 text-sky-200 border-slate-900'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveViewTab(vr.id)}
                  className="px-2.5 py-2 flex items-center gap-1.5 max-w-[190px] cursor-pointer"
                  title={`Đang ghé thăm (Chỉ xem): ${vr.name}`}
                >
                  <Eye size={12} className="shrink-0" />
                  <span className="truncate font-black">{vr.name}</span>
                </button>
                <button
                  type="button"
                  onClick={e => void handleCloseVisitTab(vr.id, e)}
                  title="Đóng tab ghé thăm phòng này"
                  className={`px-2 py-2 border-l transition cursor-pointer ${
                    isActive
                      ? 'border-slate-950/20 hover:bg-rose-500 hover:text-white'
                      : 'border-slate-700 hover:bg-rose-600 text-slate-300 hover:text-white'
                  }`}
                >
                  <X size={12} />
                </button>
              </div>
            );
          })}
        </div>

        {/* Right Button: Create Personal Room */}
        <button
          type="button"
          onClick={() => {
            setDeptActionError('');
            setShowCreateModal(true);
          }}
          className="px-3.5 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs rounded-xl border-2 border-slate-950 shadow-[0_2px_0_#000] active:translate-y-[1px] transition flex items-center gap-1.5 shrink-0 cursor-pointer"
        >
          <PlusCircle size={14} />
          <span>Tạo Phòng Cá Nhân</span>
        </button>
      </div>

      {/* Global Feedback Banner */}
      {bannerMsg && (
        <div className="p-3 rounded-xl bg-amber-50 border-2 border-slate-900 shadow-[2px_2px_0px_#0f172a] text-xs font-bold text-slate-900 flex items-center justify-between gap-2">
          <span>{bannerMsg}</span>
          <button
            type="button"
            onClick={() => setBannerMsg(null)}
            className="p-1 rounded-lg hover:bg-amber-200/60 text-slate-600 hover:text-slate-950 font-black"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 2A. SẢNH DANH SÁCH PHÒNG (5 PHÒNG HỆ THỐNG + CÁC PHÒNG CÁ NHÂN)       */}
      {/* ===================================================================== */}
      {activeViewTab === 'LOBBY' && (
        <div className="space-y-5">
          {/* Compact Search, Invite Code & 5-Topic Filter Card */}
          <div className="bg-[#fffcf7] border-2 border-slate-900 rounded-2xl shadow-[3px_3px_0px_#0f172a] p-4 space-y-3.5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <TreePine size={18} className="text-emerald-700" />
                  <span>Khám Phá Khu Vườn Chung & Phòng Cá Nhân</span>
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Bạn có thể <strong>Ghé thăm nhiều phòng cùng lúc</strong> (chế độ xem) và chọn <strong>1 Phòng chính</strong> để cống hiến EXP nuôi Cây Thông Chung.
                </p>
              </div>

              {/* Search + Quick Code Bar */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-52">
                  <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={roomSearchQuery}
                    onChange={e => setRoomSearchQuery(e.target.value)}
                    placeholder="Tìm phòng, chủ phòng..."
                    className="w-full pl-8 pr-3 py-2 rounded-xl border-2 border-slate-300 focus:border-slate-900 bg-white text-xs font-semibold focus:outline-hidden"
                  />
                </div>

                <div className="flex items-center gap-1.5 w-full sm:w-auto">
                  <div className="relative flex-1 sm:w-36">
                    <KeyRound size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={joinInviteCode}
                      onChange={e => setJoinInviteCode(e.target.value.toUpperCase())}
                      placeholder="Mã #WORK01..."
                      className="w-full pl-7 pr-2.5 py-2 rounded-xl border-2 border-slate-300 focus:border-slate-900 bg-white text-xs uppercase font-mono font-black focus:outline-hidden"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={deptActionBusy || !joinInviteCode.trim()}
                    onClick={() => void executeVisitRoom({ inviteCode: joinInviteCode.trim().toUpperCase() })}
                    className="px-2.5 py-2 rounded-xl border-2 border-slate-900 bg-sky-200 hover:bg-sky-300 disabled:opacity-40 text-slate-950 font-black text-xs shadow-[0_2px_0_#0f172a] cursor-pointer"
                    title="Ghé thăm phòng theo mã"
                  >
                    Thăm
                  </button>
                  <button
                    type="button"
                    disabled={deptActionBusy || !joinInviteCode.trim()}
                    onClick={() => void executeJoinMainRoom({ inviteCode: joinInviteCode.trim().toUpperCase() })}
                    className="px-3 py-2 rounded-xl border-2 border-slate-900 bg-[#2d364c] hover:bg-[#3d4966] disabled:opacity-40 text-white font-black text-xs shadow-[0_2px_0_#0f172a] cursor-pointer"
                    title="Tham gia chính thức theo mã"
                  >
                    Vào
                  </button>
                </div>
              </div>
            </div>

            {/* 5 Topic Filter Pills */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/80">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedTopicFilter('ALL')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black border-2 transition flex items-center gap-1.5 cursor-pointer ${
                    selectedTopicFilter === 'ALL'
                      ? 'bg-amber-400 text-slate-950 border-slate-900 shadow-[0_2px_0_#0f172a]'
                      : 'bg-white hover:bg-amber-50 text-slate-700 border-slate-300'
                  }`}
                >
                  <Flame size={13} className="text-rose-600 fill-rose-500" />
                  <span>Tất cả chủ đề</span>
                </button>

                {categories.map(cat => {
                  const active = selectedTopicFilter === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedTopicFilter(cat.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border-2 transition flex items-center gap-1.5 cursor-pointer ${
                        active
                          ? 'bg-[#2d364c] text-amber-300 border-slate-900 font-black shadow-[0_2px_0_#0f172a]'
                          : 'bg-white hover:bg-amber-50 text-slate-700 border-slate-300'
                      }`}
                    >
                      <span>{cat.icon}</span>
                      <span>{cat.label}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => void fetchPublicRooms(selectedTopicFilter)}
                className="text-xs font-bold text-slate-600 hover:text-slate-950 flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 cursor-pointer"
              >
                <RefreshCw size={12} className={isLoadingRooms ? 'animate-spin' : ''} />
                <span>Làm mới</span>
              </button>
            </div>
          </div>

          {/* SECTION 1: 5 SYSTEM ROOMS MATCHING THE 5 TOPICS */}
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-lg bg-amber-400 border-2 border-slate-900 text-slate-950 font-black text-xs">
                  🌟 5 PHÒNG HỆ THỐNG
                </span>
                <h3 className="text-xs sm:text-sm font-black text-slate-900 uppercase tracking-wide">
                  Không Gian Chung Cố Định Theo 5 Chủ Đề
                </h3>
              </div>
              <span className="text-[11px] font-semibold text-slate-500">
                Mở 24/7 • Không mật khẩu • Không biến mất khi rời phòng
              </span>
            </div>

            {isLoadingRooms ? (
              <div className="p-8 text-center bg-[#fffcf7] border-2 border-slate-900 rounded-2xl text-xs font-bold text-slate-500">
                Đang tải 5 phòng hệ thống...
              </div>
            ) : systemRooms.length === 0 ? (
              <div className="p-6 text-center bg-[#fffcf7] border-2 border-slate-900 rounded-2xl text-xs font-bold text-slate-500">
                Không có phòng hệ thống nào khớp từ khóa tìm kiếm.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
                {systemRooms.map(room => renderRoomCard(room))}
              </div>
            )}
          </section>

          {/* SECTION 2: USER-CREATED PERSONAL ROOMS */}
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 pt-2">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-lg bg-violet-300 border-2 border-slate-900 text-slate-950 font-black text-xs">
                  🏡 PHÒNG CÁ NHÂN ({personalRooms.length})
                </span>
                <h3 className="text-xs sm:text-sm font-black text-slate-900 uppercase tracking-wide">
                  Phòng Do Người Dùng Tạo
                </h3>
              </div>
              <span className="text-[11px] font-semibold text-slate-500">
                Chủ phòng toàn quyền (Mật khẩu, Phó phòng, Đuổi) • Tự biến mất khi Chủ phòng rời đi
              </span>
            </div>

            {personalRooms.length === 0 ? (
              <div className="bg-[#fffcf7] border-2 border-dashed border-slate-400 rounded-2xl p-7 text-center space-y-2.5">
                <div className="text-sm font-black text-slate-800">
                  Hiện chưa có phòng cá nhân nào đang mở ở chủ đề này
                </div>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Hãy tự tạo phòng riêng của bạn (có thể đặt mật khẩu, bổ nhiệm Phó phòng và quản lý thành viên). Khi bạn rời khỏi phòng cá nhân của mình, phòng sẽ tự động giải tán gọn gàng!
                </p>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs border-2 border-slate-900 shadow-[0_2px_0_#0f172a] cursor-pointer"
                >
                  <Sparkles size={14} />
                  <span>Tạo Phòng Cá Nhân Của Tôi</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {personalRooms.map(room => renderRoomCard(room))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 2B. KHÔNG GIAN BÊN TRONG PHÒNG (PHÒNG CHÍNH HOẶC PHÒNG ĐANG THĂM)     */}
      {/* ===================================================================== */}
      {activeViewTab !== 'LOBBY' && (
        <>
          {isLoadingRoom || !gardenData ? (
            <div className="flex flex-col items-center justify-center p-12 bg-[#fffcf7] border-2 border-slate-900 rounded-2xl text-slate-500">
              <div className="animate-spin text-3xl mb-2">🎄</div>
              <div className="text-xs font-bold">Đang mở không gian Khu Vườn...</div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* VISITOR READ-ONLY BANNER */}
              {isVisitorMode && (
                <div className="bg-sky-100 border-2 border-slate-900 rounded-2xl shadow-[2px_2px_0px_#0f172a] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-sky-400 border-2 border-slate-900 flex items-center justify-center text-slate-950 shrink-0">
                      <Eye size={16} />
                    </div>
                    <div>
                      <div className="text-xs font-black text-slate-900">
                        Chế độ Khách Thăm Phòng — Chỉ xem, không cống hiến EXP
                      </div>
                      <div className="text-[11px] text-slate-700">
                        Bạn đang mở xem phòng <strong>{gardenData.departmentName}</strong>. Để tưới cây, treo quả cầu hoặc trò chuyện, hãy chuyển phòng này làm Phòng chính.
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={deptActionBusy}
                      onClick={() => {
                        if (myOwnedPersonalRoom && myOwnedPersonalRoom.id !== gardenData.departmentId) {
                          setDissolveConfirm({
                            kind: 'SWITCH_MAIN',
                            ownedRoomId: myOwnedPersonalRoom.id,
                            ownedRoomName: myOwnedPersonalRoom.name,
                            targetRoom: {
                              id: gardenData.departmentId,
                              name: gardenData.departmentName,
                              inviteCode: gardenData.inviteCode || '',
                              themeLabel: gardenData.themeLabel || 'Làm việc',
                              themeIcon: gardenData.themeIcon || '💼',
                              gardenLevel: gardenData.gardenLevel,
                              gardenExp: gardenData.gardenExp,
                              likesCount: likesCount,
                              memberCount: members.length
                            }
                          });
                        } else {
                          void executeJoinMainRoom({
                            deptId: gardenData.departmentId,
                            roomName: gardenData.departmentName
                          });
                        }
                      }}
                      className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs border-2 border-slate-900 shadow-[0_2px_0_#0f172a] cursor-pointer"
                    >
                      🌱 Tham gia làm Phòng Chính
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCloseVisitTab(gardenData.departmentId)}
                      className="px-3 py-1.5 rounded-xl bg-white hover:bg-rose-50 text-rose-700 font-bold text-xs border border-rose-300 cursor-pointer"
                    >
                      Đóng tab thăm ✕
                    </button>
                  </div>
                </div>
              )}

              {/* ROOM HEADER & CONTROLS */}
              <div className="bg-[#fffcf7] border-2 border-slate-900 rounded-2xl shadow-[3px_3px_0px_#0f172a] p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="w-11 h-11 rounded-xl bg-amber-400 border-2 border-slate-900 flex items-center justify-center text-slate-950 shadow-[2px_2px_0px_#0f172a] shrink-0">
                      <TreePine size={22} />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h2 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                          {gardenData.departmentName}
                        </h2>
                        {gardenData.isSystemRoom ? (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-amber-200 text-slate-950 border border-slate-900">
                            🌟 Phòng Hệ Thống
                          </span>
                        ) : (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-violet-200 text-slate-950 border border-slate-900">
                            🏡 Phòng Cá Nhân
                          </span>
                        )}
                        <span className="text-[10px] font-black px-2 py-0.5 bg-[#2d364c] text-amber-300 rounded-md border border-slate-900">
                          {gardenData.themeIcon} {gardenData.themeLabel}
                        </span>
                        {gardenData.hasPassword ? (
                          <span className="text-[10px] font-black px-2 py-0.5 bg-rose-100 text-rose-800 rounded-md border border-rose-300 flex items-center gap-1">
                            <Lock size={10} /> Có mật khẩu
                          </span>
                        ) : null}
                        {renderRoleBadge(gardenData.myRole, gardenData.isSystemRoom)}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 mt-1">
                        {!gardenData.isSystemRoom && gardenData.ownerName && (
                          <span>
                            👑 Chủ phòng: <strong className="text-slate-900">{gardenData.ownerName}</strong>
                          </span>
                        )}
                        <span>
                          🌱 Cây Thông: <strong className="text-emerald-700">Lv.{gardenData.gardenLevel}</strong> ({gardenData.gardenExp}/{gardenData.expNeededForNextLevel} EXP • Buff x{gardenData.buffMultiplier})
                        </span>
                        <span className="text-rose-700 font-bold">❤️ {likesCount} Like</span>
                      </div>
                    </div>
                  </div>

                  {/* Clean Action Toolbar */}
                  <div className="flex flex-wrap items-center gap-2">
                    {/* Copy Invite Code */}
                    <button
                      type="button"
                      onClick={() => void copyInviteCode()}
                      className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl border border-slate-300 flex items-center gap-1.5 cursor-pointer"
                      title="Sao chép mã mời phòng"
                    >
                      {copiedCode ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                      <span className="font-mono font-black">#{gardenData.inviteCode}</span>
                    </button>

                    {/* Like Button (only active for official members) */}
                    {!isVisitorMode && (
                      <button
                        type="button"
                        onClick={() => void handleLikeRoom()}
                        disabled={isLikingRoom}
                        className={`px-3 py-2 rounded-xl border-2 border-slate-900 text-xs font-black shadow-[0_2px_0_#0f172a] transition flex items-center gap-1.5 cursor-pointer ${
                          hasLikedRoom
                            ? 'bg-rose-100 text-rose-800'
                            : canLikeNow
                            ? 'bg-rose-500 hover:bg-rose-400 text-white'
                            : 'bg-white hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <ThumbsUp size={13} className={hasLikedRoom || canLikeNow ? 'fill-current' : ''} />
                        {hasLikedRoom ? (
                          <span>Đã Like ({likesCount})</span>
                        ) : canLikeNow ? (
                          <span>Like (+1)</span>
                        ) : (
                          <span>⏳ {formatCountdown(remainingSecondsToLike)}</span>
                        )}
                      </button>
                    )}

                    {/* Owner Room Settings Button (Name, Topic, Password) */}
                    {gardenData.canManageRoom && (
                      <button
                        type="button"
                        onClick={openOwnerRoomSettings}
                        className="px-3 py-2 bg-[#2d364c] hover:bg-[#3d4966] text-amber-300 border-2 border-slate-900 shadow-[0_2px_0_#0f172a] text-xs font-black rounded-xl flex items-center gap-1.5 cursor-pointer"
                      >
                        <Settings size={13} />
                        <span>Cài đặt phòng</span>
                      </button>
                    )}

                    {/* Change Background (Owner/Deputy in personal room, or Member in system room) */}
                    {canChangeBackground && gardenData.canChangeBackground && !isVisitorMode && (
                      <button
                        type="button"
                        onClick={() => setShowBgSelector(true)}
                        className="px-3 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 border-2 border-slate-900 shadow-[0_2px_0_#0f172a] text-xs font-black rounded-xl flex items-center gap-1.5 cursor-pointer"
                      >
                        <ImageIcon size={13} />
                        <span>Đổi cảnh</span>
                      </button>
                    )}

                    {/* Leave / Dissolve Button */}
                    <button
                      type="button"
                      disabled={deptActionBusy}
                      onClick={() => void handleRequestLeaveCurrentRoom()}
                      className="px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xl border-2 border-rose-300 text-xs font-black flex items-center gap-1.5 cursor-pointer"
                    >
                      <LogOut size={13} />
                      <span>
                        {isVisitorMode
                          ? 'Đóng thăm'
                          : !gardenData.isSystemRoom && gardenData.myRole === 'OWNER'
                          ? 'Rời & Giải tán'
                          : 'Rời phòng'}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Garden EXP Progress Bar */}
                <div className="mt-3.5 pt-3 border-t border-slate-200/80 flex items-center gap-3">
                  <span className="text-[11px] font-black text-slate-700 shrink-0">
                    🎄 Tiến trình Cây Lv.{gardenData.gardenLevel}
                  </span>
                  <div className="flex-1 bg-slate-100 h-2.5 rounded-full overflow-hidden border border-slate-300">
                    <div
                      className="bg-gradient-to-r from-emerald-500 to-amber-400 h-full rounded-full transition-all duration-500"
                      style={{ width: `${Math.max(4, gardenData.expProgress)}%` }}
                    />
                  </div>
                  <span className="text-[11px] font-mono font-black text-slate-700 shrink-0">
                    {gardenData.expProgress}%
                  </span>
                </div>
              </div>

              {/* MAIN 460px PIXEL GARDEN CANVAS STAGE */}
              <div
                ref={gardenStageRef}
                className="relative w-full h-[450px] border-2 border-slate-900 rounded-2xl shadow-[3px_3px_0px_#0f172a] overflow-hidden select-none"
                style={{
                  backgroundImage: `url(${gardenData.background?.imageUrl || '/backgrounds/garden_spring.png'})`,
                  ...(gardenData.background
                    ? getBackgroundFrameStyle(gardenData.background)
                    : { backgroundSize: 'cover', backgroundPosition: 'center', imageRendering: 'pixelated' as const })
                }}
              >
                <PixelArtBackground
                  imageUrl={gardenData.background?.imageUrl || '/backgrounds/garden_spring.png'}
                  animationFrames={gardenData.background?.animationFrames || 1}
                  animationFps={gardenData.background?.animationFps || 0}
                  animationColumns={
                    gardenData.background?.animationColumns || gardenData.background?.animationFrames || 1
                  }
                  animationRows={gardenData.background?.animationRows || 1}
                />

                {/* Top-Left Canvas Overlay Info */}
                <div className="absolute top-3.5 left-3.5 flex flex-wrap items-center gap-2 z-20">
                  <div className="bg-slate-900/80 backdrop-blur-xs text-white px-3 py-1.5 rounded-xl text-xs font-semibold border border-white/20 flex items-center gap-1.5">
                    <span>📍</span>
                    <span>{gardenData.background?.name || 'Khu Vườn Mùa Xuân'}</span>
                  </div>
                  {!isVisitorMode && (
                    <div className="bg-slate-900/80 backdrop-blur-xs text-amber-300 px-3 py-1.5 rounded-xl text-xs font-bold border border-white/20 flex items-center gap-1.5">
                      <Clock size={12} />
                      <span>
                        Ở phòng: {Math.floor(secondsInRoom / 60)}p {secondsInRoom % 60}s
                      </span>
                    </div>
                  )}
                </div>

                {/* Top-Right Canvas Utility Buttons */}
                <div className="absolute top-3.5 right-3.5 flex items-center gap-2 z-20">
                  <button
                    type="button"
                    onClick={handleCaptureGardenSnapshot}
                    className="px-3 py-1.5 bg-slate-900/75 hover:bg-slate-900 text-white text-xs font-semibold rounded-xl border border-white/20 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Camera size={13} /> <span>Chụp hình</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleBgm?.()}
                    title={isBgmPlaying ? 'Tắt nhạc nền' : 'Bật nhạc nền'}
                    className={`p-2 rounded-xl border transition cursor-pointer ${
                      isBgmPlaying
                        ? 'bg-amber-400 text-slate-950 border-slate-950'
                        : 'bg-slate-900/75 text-white border-white/20'
                    }`}
                  >
                    <Music size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (document.fullscreenElement) document.exitFullscreen();
                      else document.documentElement.requestFullscreen();
                    }}
                    className="p-2 bg-slate-900/75 hover:bg-slate-900 text-white rounded-xl border border-white/20 cursor-pointer"
                  >
                    <Maximize2 size={13} />
                  </button>
                </div>

                {/* COMMUNAL TREE (Controlled by Admin & Room Owner) */}
                {gardenData.treeVisible !== false && (() => {
                  const lvl = gardenData.gardenLevel || 1;
                  const stageName = gardenData.activeTreeType?.name || (
                    lvl === 1
                      ? 'Cây Thông Mầm Xanh'
                      : lvl === 2
                      ? 'Cây Thông Tỏa Sáng'
                      : lvl === 3
                      ? 'Cây Thông Lung Linh'
                      : lvl === 4
                      ? 'Cây Thông Phúc Lành'
                      : 'Cây Thông Huyền Thoại'
                  );

                  return (
                    <div
                      className="absolute left-1/2 top-[43%] -translate-x-1/2 -translate-y-1/2 z-15 flex flex-col items-center select-none"
                      style={{ filter: 'drop-shadow(0 10px 14px rgba(15,23,42,0.35))' }}
                    >
                      {treeEffect === 'WATERING' && (
                        <div className="absolute -top-20 left-1/2 -translate-x-1/2 flex flex-col items-center pointer-events-none z-30 px-fx-bob">
                          <PixelRainCloud px={3} />
                          <span className="mt-1 px-2.5 py-0.5 rounded-full bg-sky-500 text-white font-black text-[10px] border border-slate-950 whitespace-nowrap">
                            +25 EXP Khu Vườn • +15 EXP Pet!
                          </span>
                        </div>
                      )}
                      {treeEffect === 'HEARTS' && (
                        <div className="absolute -top-18 left-1/2 -translate-x-1/2 flex flex-col items-center pointer-events-none z-30 px-fx-bob">
                          <PixelHeartBurst px={3} />
                          <span className="mt-1 px-2.5 py-0.5 rounded-full bg-rose-500 text-white font-black text-[10px] border border-slate-950 whitespace-nowrap">
                            Lan tỏa năng lượng tích cực cả phòng!
                          </span>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => setShowTreePanel(prev => !prev)}
                        className="mb-1.5 px-3 py-1 rounded-full bg-slate-900/90 hover:bg-slate-900 text-white border-2 border-amber-400 shadow-[0_2px_0_#000] flex items-center gap-1.5 cursor-pointer"
                      >
                        <span className="text-xs">🎄</span>
                        <span className="text-[11px] font-black text-amber-300">{stageName}</span>
                        <span className="text-[10px] font-mono font-black bg-emerald-500 text-slate-950 px-1.5 rounded-full">
                          Lv.{lvl}
                        </span>
                      </button>

                      <ChristmasTreeCanvas
                        gardenLevel={lvl}
                        treeType={gardenData.activeTreeType}
                        ornamentCatalog={gardenData.allOrnamentCatalog || gardenData.ornamentCatalog}
                        ornaments={ornaments}
                        slotCount={ornamentSlots}
                        selectedOrnament={ornaments.find(o => o.id === selectedOrnamentId) ?? null}
                        busy={ornamentBusy}
                        readOnly={isVisitorMode}
                        onTreeClick={() => {
                          setSelectedOrnamentId(null);
                          setShowTreePanel(prev => !prev);
                        }}
                        onEmptySlotClick={openHangOrnament}
                        onOrnamentClick={o => {
                          setShowTreePanel(false);
                          setSelectedOrnamentId(prev => (prev === o.id ? null : o.id));
                        }}
                        onCloseSelected={() => setSelectedOrnamentId(null)}
                        onBless={o => void handleBlessOrnament(o)}
                        onRemove={o => void handleRemoveOrnament(o)}
                      />

                      {showTreePanel && !isVisitorMode && (
                        <div className="absolute left-1/2 top-full mt-1.5 -translate-x-1/2 bg-[#fffcf7]/95 border-2 border-slate-900 rounded-2xl shadow-[3px_3px_0px_#0f172a] p-2.5 flex items-center gap-2 z-30 whitespace-nowrap">
                          <button
                            type="button"
                            disabled={treeActionBusy}
                            onClick={() => void handleWaterGarden()}
                            className="px-2.5 py-1.5 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-black text-[11px] border-2 border-slate-900 flex items-center gap-1 cursor-pointer"
                          >
                            <Droplets size={12} /> <span>Tưới Cây (+25 EXP)</span>
                          </button>
                          <button
                            type="button"
                            disabled={treeActionBusy}
                            onClick={() => void handleSendHearts()}
                            className="px-2.5 py-1.5 rounded-xl bg-rose-400 hover:bg-rose-300 text-slate-950 font-black text-[11px] border-2 border-slate-900 flex items-center gap-1 cursor-pointer"
                          >
                            <Heart size={12} className="fill-current" /> <span>Chúc Phúc (+15 EXP)</span>
                          </button>
                          <span className="px-2 py-1 rounded-xl bg-emerald-100 border border-emerald-400 text-emerald-900 font-bold text-[10px]">
                            🎄 {ornaments.length}/{ornamentSlots} quả cầu
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Roaming Member Pets */}
                {gardenData.pets.map((p, idx) => {
                  const defaultLefts = [20, 34, 68, 80, 26];
                  const leftPercent = p.positionX || defaultLefts[idx % defaultLefts.length];
                  const topPercent = p.positionY || 66 + (idx % 3) * 5;

                  return (
                    <div
                      key={p.id}
                      className="absolute transform -translate-x-1/2 -translate-y-1/2 cursor-pointer transition-all hover:scale-105"
                      style={{ left: `${leftPercent}%`, top: `${topPercent}%` }}
                      onClick={() => {
                        if (p.isCurrentUsersPet) return;
                        if (!guardContributionAllowed()) return;
                        setSelectedPetToGift(p);
                      }}
                    >
                      <div className="absolute -top-7 left-1/2 -translate-x-1/2 bg-white/95 border border-slate-300 rounded-full px-2 py-0.5 text-[10px] font-bold text-slate-800 whitespace-nowrap shadow-xs flex items-center gap-1">
                        <span>{p.name}</span>
                        <span className="text-amber-600 text-[9px] font-mono">Lv.{p.level}</span>
                        {p.isCurrentUsersPet && (
                          <span className="text-[8px] bg-amber-400 text-slate-950 font-black px-1 rounded-sm">Bạn</span>
                        )}
                      </div>
                      <PixelPetCanvas
                        petType={p.petType}
                        currentState={(p.currentState as any) || 'IDLE'}
                        scaleSize="MEDIUM"
                      />
                      <div className="w-16 h-3 bg-slate-800/20 rounded-full filter blur-[2px] mx-auto -mt-2" />
                    </div>
                  );
                })}

                {/* Bottom Action Strip inside Canvas */}
                <div className="absolute bottom-3.5 left-1/2 -translate-x-1/2 flex flex-wrap items-center justify-center gap-2 z-20 w-full px-4">
                  {gardenData.treeVisible === false ? (
                    <div className="px-4 py-2 rounded-xl bg-slate-950/85 text-amber-200 border border-amber-400/40 backdrop-blur-xs text-xs font-bold flex items-center gap-2 shadow-lg">
                      <span>
                        {gardenData.treeFeatureEnabled === false
                          ? '🌲 Quản trị viên đang tạm tắt tính năng Cây Chung trên hệ thống.'
                          : '🌲 Chủ phòng đã tắt hiển thị Cây Chung trong phòng này.'}
                      </span>
                      {gardenData.treeFeatureEnabled !== false && gardenData.canManageRoom && (
                        <button
                          type="button"
                          onClick={openOwnerRoomSettings}
                          className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[11px] cursor-pointer"
                        >
                          Bật lại cây
                        </button>
                      )}
                    </div>
                  ) : isVisitorMode ? (
                    <div className="px-4 py-2 rounded-xl bg-slate-950/85 text-sky-200 border border-sky-400/40 backdrop-blur-xs text-xs font-bold flex items-center gap-2 shadow-lg">
                      <Eye size={14} className="text-sky-400" />
                      <span>Đang xem với tư cách Khách thăm — Nhấp vào quả cầu trên cây để đọc lời chúc của mọi người!</span>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={treeActionBusy}
                        onClick={() => void handleWaterGarden()}
                        className="px-4 py-2 bg-slate-900/90 hover:bg-slate-900 text-white rounded-xl text-xs font-bold border border-white/20 shadow-md flex items-center gap-1.5 cursor-pointer"
                      >
                        <Droplets size={14} className="text-sky-400" />
                        <span>Tưới Cây (+25 EXP)</span>
                      </button>

                      <button
                        type="button"
                        disabled={treeActionBusy}
                        onClick={() => void handleSendHearts()}
                        className="px-4 py-2 bg-slate-900/90 hover:bg-slate-900 text-white rounded-xl text-xs font-bold border border-white/20 shadow-md flex items-center gap-1.5 cursor-pointer"
                      >
                        <Heart size={14} className="text-pink-400 fill-pink-400" />
                        <span>Thả Tim (+15 EXP)</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const emptyIdx = Array.from({ length: ornamentSlots }, (_, i) => i).find(
                            idx => !ornaments.some(o => o.slot === idx)
                          );
                          if (emptyIdx !== undefined) openHangOrnament(emptyIdx);
                          else showBanner('🎄 Tất cả nhánh hiện tại đã đầy quả cầu! Hãy tưới cây nâng cấp để mở thêm nhánh mới nhé.');
                        }}
                        className="px-4 py-2 bg-emerald-400 hover:bg-emerald-300 text-slate-950 border-2 border-slate-900 shadow-[0_2px_0_#0f172a] rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer"
                      >
                        <span>🎄 Treo Quả Cầu (+10 EXP)</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const inputEl = document.getElementById('garden-room-chat-input');
                          inputEl?.focus();
                        }}
                        className="px-4 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 border-2 border-slate-900 shadow-[0_2px_0_#0f172a] rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer"
                      >
                        <MessageCircle size={14} />
                        <span>Chat phòng</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* =============================================================== */}
              {/* 3-COLUMN WORKSPACE BELOW STAGE: MEMBERS/ADMIN | LOGS | CHAT     */}
              {/* =============================================================== */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* COL 1 (4 cols): THÀNH VIÊN, KHÁCH THĂM & QUẢN TRỊ PHÒNG */}
                <div className="lg:col-span-4 bg-[#fffcf7] border-2 border-slate-900 rounded-2xl shadow-[3px_3px_0px_#0f172a] p-4 flex flex-col justify-between space-y-3">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                      <h3 className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-1.5">
                        <Users size={15} className="text-blue-600" />
                        <span>Thành Viên ({members.length}) & Khách ({visitors.length})</span>
                      </h3>
                      {onOpenFriends && (
                        <button
                          type="button"
                          onClick={onOpenFriends}
                          className="text-[11px] font-black text-blue-700 hover:underline cursor-pointer"
                        >
                          Bạn bè →
                        </button>
                      )}
                    </div>

                    <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                      {members.map(m => {
                        const isMe = m.id === currentUser?.id;
                        const canOwnerPromote =
                          !gardenData.isSystemRoom && gardenData.myRole === 'OWNER' && !isMe;
                        const canKickThisMember =
                          !gardenData.isSystemRoom &&
                          !isMe &&
                          (gardenData.myRole === 'OWNER' ||
                            (gardenData.myRole === 'DEPUTY' && m.roomRole === 'MEMBER'));

                        return (
                          <div
                            key={m.id}
                            className="p-2 rounded-xl bg-white border border-slate-200 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="text-xs font-black text-slate-900 truncate">{m.fullName}</span>
                                {isMe && (
                                  <span className="text-[9px] font-black px-1.5 py-0.2 bg-amber-100 text-amber-800 rounded">
                                    Bạn
                                  </span>
                                )}
                                {renderRoleBadge(m.roomRole || 'MEMBER', gardenData.isSystemRoom)}
                              </div>
                              {m.userPet && (
                                <div className="text-[11px] text-slate-500 truncate mt-0.5">
                                  🐾 {m.userPet.name} (Lv.{m.userPet.level})
                                </div>
                              )}
                            </div>

                            {(canOwnerPromote || canKickThisMember) && (
                              <div className="flex items-center gap-1 shrink-0">
                                {canOwnerPromote && (
                                  <button
                                    type="button"
                                    disabled={moderationBusyId === m.id}
                                    onClick={() => void handleToggleDeputyRole(m)}
                                    title={
                                      m.roomRole === 'DEPUTY'
                                        ? 'Gỡ chức Phó phòng'
                                        : 'Bổ nhiệm làm Phó phòng'
                                    }
                                    className={`px-2 py-1 rounded-lg text-[10px] font-black border transition cursor-pointer ${
                                      m.roomRole === 'DEPUTY'
                                        ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'
                                        : 'bg-indigo-100 hover:bg-indigo-200 text-indigo-900 border-indigo-300'
                                    }`}
                                  >
                                    {m.roomRole === 'DEPUTY' ? 'Bỏ Phó' : '+ Phó phòng'}
                                  </button>
                                )}
                                {canKickThisMember && (
                                  <button
                                    type="button"
                                    disabled={moderationBusyId === m.id}
                                    onClick={() => setConfirmKickTarget(m)}
                                    title="Mời rời khỏi phòng"
                                    className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-500 text-rose-600 hover:text-white border border-rose-200 transition cursor-pointer"
                                  >
                                    <UserMinus size={12} />
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}

                      {visitors.length > 0 && (
                        <div className="pt-2 space-y-1.5">
                          <div className="text-[10px] font-black uppercase text-sky-700 tracking-wider px-1">
                            👀 Khách đang ghé thăm ({visitors.length})
                          </div>
                          {visitors.map(v => {
                            const isMe = v.id === currentUser?.id;
                            const canKickVisitor =
                              !gardenData.isSystemRoom &&
                              !isMe &&
                              (gardenData.myRole === 'OWNER' || gardenData.myRole === 'DEPUTY');
                            return (
                              <div
                                key={`vis-${v.id}`}
                                className="p-2 rounded-xl bg-sky-50/70 border border-sky-200 flex items-center justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1">
                                    <span className="text-xs font-bold text-slate-800 truncate">{v.fullName}</span>
                                    <span className="text-[9px] font-black px-1.5 py-0.2 bg-sky-200 text-sky-900 rounded">
                                      Khách
                                    </span>
                                  </div>
                                </div>
                                {canKickVisitor && (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmKickTarget({ ...v, roomRole: 'VISITOR' })}
                                    title="Mời khách rời khỏi phòng"
                                    className="p-1.5 rounded-lg bg-white hover:bg-rose-500 text-rose-600 hover:text-white border border-rose-200 transition cursor-pointer"
                                  >
                                    <UserMinus size={12} />
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>

                  {!gardenData.isSystemRoom && (
                    <div className="p-2.5 rounded-xl bg-amber-50/80 border border-amber-200 text-[11px] text-slate-700">
                      {gardenData.myRole === 'OWNER'
                        ? '👑 Bạn là Chủ phòng: toàn quyền đặt mật khẩu, bổ nhiệm Phó phòng, đuổi người vi phạm. Khi bạn rời phòng, phòng sẽ tự giải tán.'
                        : gardenData.myRole === 'DEPUTY'
                        ? '🛡️ Bạn là Phó phòng: được hỗ trợ Chủ phòng đổi cảnh khu vườn và mời thành viên/khách vi phạm rời phòng.'
                        : '🏡 Phòng cá nhân sẽ tự động giải tán khi Chủ phòng thoát khỏi phòng.'}
                    </div>
                  )}
                </div>

                {/* COL 2 (4 cols): NHẬT KÝ CÂY THÔNG & PHÒNG */}
                <div className="lg:col-span-4 bg-[#fffcf7] border-2 border-slate-900 rounded-2xl shadow-[3px_3px_0px_#0f172a] p-4 space-y-2.5">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                    <h3 className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-1.5">
                      <Clock size={15} className="text-emerald-600" />
                      <span>Nhật Ký Hoạt Động</span>
                    </h3>
                    <span className="text-[10px] text-emerald-700 font-black">● Trực tiếp</span>
                  </div>

                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {liveLogs.map(log => (
                      <div
                        key={log.id}
                        className="flex items-start justify-between text-xs p-2.5 rounded-xl bg-emerald-50 border border-emerald-200"
                      >
                        <div className="flex items-start gap-2">
                          <span>{log.icon}</span>
                          <span className="text-slate-800 font-semibold">{log.text}</span>
                        </div>
                        <span className="text-[10px] text-emerald-700 font-mono font-bold shrink-0 ml-2">
                          {log.time}
                        </span>
                      </div>
                    ))}

                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
                      🎄 <strong>Cây Thông Chung (Lv.{gardenData.gardenLevel})</strong> hiện có{' '}
                      <strong>{ornaments.length}/{ornamentSlots}</strong> quả cầu lời chúc và ban phước{' '}
                      <strong className="text-emerald-700">x{gardenData.buffMultiplier} EXP</strong>.
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
                      ❤️ Phòng đang có <strong className="text-rose-600">{likesCount} lượt Like</strong> trong chủ đề{' '}
                      <strong>{gardenData.themeLabel}</strong>.
                    </div>
                  </div>
                </div>

                {/* COL 3 (4 cols): CHAT PHÒNG */}
                <div className="lg:col-span-4 bg-[#fffcf7] border-2 border-slate-900 rounded-2xl shadow-[3px_3px_0px_#0f172a] p-4 flex flex-col justify-between space-y-2.5">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                    <h3 className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-1.5">
                      <MessageSquare size={15} className="text-amber-500" />
                      <span>Trò Chuyện Phòng</span>
                    </h3>
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  </div>

                  <div className="h-48 overflow-y-auto space-y-2 p-2 bg-slate-50/80 border border-slate-200 rounded-xl text-xs">
                    {roomMessages.length === 0 ? (
                      <div className="text-center py-10 text-slate-400">
                        Chưa có tin nhắn nào. Hãy gửi lời chào mọi người nhé! 👋
                      </div>
                    ) : (
                      roomMessages.map(msg => {
                        const isMe = msg.senderId === currentUser?.id;
                        return (
                          <div key={msg.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                            <div className="flex items-center gap-1 text-[10px] text-slate-500 mb-0.5 px-1">
                              <span className="font-bold text-slate-700">{msg.senderName || 'Thành viên'}</span>
                              {msg.petName && <span className="text-amber-600">({msg.petName})</span>}
                            </div>
                            <div
                              className={`max-w-[88%] px-3 py-1.5 rounded-xl text-xs ${
                                isMe
                                  ? 'bg-[#2d364c] text-white rounded-br-none'
                                  : 'bg-white text-slate-800 border border-slate-200 rounded-bl-none'
                              }`}
                            >
                              {msg.content}
                            </div>
                          </div>
                        );
                      })
                    )}
                    <div ref={chatContainerRef} />
                  </div>

                  {isVisitorMode ? (
                    <div className="px-3 py-2 rounded-xl bg-sky-50 border border-sky-200 text-[11px] font-bold text-sky-900 text-center">
                      👀 Khách thăm chỉ xem tin nhắn. Tham gia làm Phòng chính để trò chuyện!
                    </div>
                  ) : (
                    <form onSubmit={e => void handleSendRoomMessage(e)} className="flex gap-2">
                      <input
                        id="garden-room-chat-input"
                        type="text"
                        value={chatInput}
                        onChange={e => setChatInput(e.target.value)}
                        placeholder="Gửi tin nhắn trong phòng..."
                        maxLength={500}
                        className="flex-1 px-3 py-2 border-2 border-slate-300 focus:border-slate-900 rounded-xl text-xs bg-white focus:outline-hidden"
                      />
                      <button
                        type="submit"
                        disabled={isSendingMessage || !chatInput.trim()}
                        className="px-3.5 py-2 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-black text-xs rounded-xl border-2 border-slate-900 cursor-pointer"
                      >
                        <Send size={14} />
                      </button>
                    </form>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* ===================================================================== */}
      {/* MODAL 1: TẠO PHÒNG CÁ NHÂN MỚI (CHỌN 5 CHỦ ĐỀ + MẬT KHẨU TÙY CHỌN)    */}
      {/* ===================================================================== */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={e => void handleCreatePersonalRoom(e, false)}
            className="bg-[#fffcf7] border-2 border-slate-900 rounded-2xl shadow-[4px_4px_0px_#0f172a] max-w-lg w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <Crown size={18} className="text-amber-500" />
                <h3 className="text-sm sm:text-base font-black text-slate-900">Tạo Phòng Cá Nhân Của Bạn</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X size={16} />
              </button>
            </div>

            {deptActionError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-300 text-xs font-bold text-rose-700">
                {deptActionError}
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-black text-slate-800 mb-1.5">
                  1. Chọn chủ đề phòng (1 trong 5 chủ đề)
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                  {categories.map(cat => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setNewDeptTopic(cat.id)}
                      className={`px-2 py-2 rounded-xl border text-[11px] font-bold flex flex-col items-center gap-0.5 transition cursor-pointer ${
                        newDeptTopic === cat.id
                          ? 'bg-[#2d364c] text-amber-300 border-2 border-slate-900 font-black shadow-[0_2px_0_#0f172a]'
                          : 'bg-white hover:bg-amber-50 text-slate-700 border-slate-300'
                      }`}
                    >
                      <span className="text-base">{cat.icon}</span>
                      <span>{cat.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-black text-slate-800">2. Tên phòng cá nhân</label>
                  <button
                    type="button"
                    onClick={() => {
                      const cat = categories.find(c => c.id === newDeptTopic) || DEFAULT_ROOM_CATEGORIES[0];
                      setNewDeptName(`Phòng ${cat.label} của ${currentUser?.fullName || 'Tôi'}`);
                    }}
                    className="text-[11px] font-bold text-blue-700 hover:underline"
                  >
                    + Điền tên gợi ý
                  </button>
                </div>
                <input
                  type="text"
                  value={newDeptName}
                  onChange={e => setNewDeptName(e.target.value)}
                  maxLength={80}
                  placeholder={`VD: Phòng Làm Việc của ${currentUser?.fullName || 'Phi Hùng'}`}
                  className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-300 focus:border-slate-900 bg-white text-xs font-bold text-slate-900 focus:outline-hidden"
                />
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                <label className="flex items-center justify-between cursor-pointer">
                  <div className="flex items-center gap-2">
                    {newDeptUsePassword ? (
                      <Lock size={14} className="text-rose-600" />
                    ) : (
                      <Unlock size={14} className="text-emerald-600" />
                    )}
                    <span className="text-xs font-black text-slate-800">3. Đặt mật khẩu bảo vệ phòng</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={newDeptUsePassword}
                    onChange={e => setNewDeptUsePassword(e.target.checked)}
                    className="w-4 h-4 accent-slate-900 cursor-pointer"
                  />
                </label>

                {newDeptUsePassword && (
                  <div className="relative">
                    <input
                      type={showNewPasswordText ? 'text' : 'password'}
                      value={newDeptPassword}
                      onChange={e => setNewDeptPassword(e.target.value)}
                      maxLength={64}
                      placeholder="Nhập mật khẩu phòng (tối thiểu 3 ký tự)..."
                      className="w-full pl-3.5 pr-9 py-2 rounded-xl border-2 border-slate-300 focus:border-slate-900 bg-white text-xs font-bold focus:outline-hidden"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPasswordText(p => !p)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-900"
                    >
                      {showNewPasswordText ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>
                )}
              </div>

              <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-[11px] text-amber-950 space-y-1">
                <div className="font-black">📌 Quy tắc phòng cá nhân:</div>
                <div>• Bạn là <strong>Chủ phòng toàn quyền</strong>: đổi mật khẩu, bổ nhiệm Phó phòng, đuổi người vi phạm.</div>
                <div>• Bạn vẫn có thể <strong>Ghé thăm</strong> các phòng khác cùng lúc mà không mất phòng của mình.</div>
                <div>• Khi bạn (Chủ phòng) bấm <strong>Rời phòng</strong>, phòng cá nhân này sẽ giải tán và biến mất.</div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={deptActionBusy}
                className="px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-black text-xs border-2 border-slate-900 shadow-[0_2px_0_#0f172a] cursor-pointer"
              >
                {deptActionBusy ? 'Đang tạo...' : '🚀 Tạo Phòng Ngay'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 2: NHẬP MẬT KHẨU ĐỂ VÀO HOẶC GHÉ THĂM PHÒNG RIÊNG TƯ            */}
      {/* ===================================================================== */}
      {passwordPrompt && (
        <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={e => {
              e.preventDefault();
              if (!passwordInput.trim()) {
                setPasswordError('Vui lòng nhập mật khẩu phòng.');
                return;
              }
              if (passwordPrompt.intent === 'VISIT') {
                void executeVisitRoom({
                  deptId: passwordPrompt.deptId,
                  inviteCode: passwordPrompt.inviteCode,
                  password: passwordInput.trim(),
                  roomName: passwordPrompt.roomName
                });
              } else {
                void executeJoinMainRoom({
                  deptId: passwordPrompt.deptId,
                  inviteCode: passwordPrompt.inviteCode,
                  password: passwordInput.trim(),
                  roomName: passwordPrompt.roomName
                });
              }
            }}
            className="bg-[#fffcf7] border-2 border-slate-900 rounded-2xl shadow-[4px_4px_0px_#0f172a] max-w-sm w-full p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-rose-100 border border-rose-300 flex items-center justify-center text-rose-700">
                  <Lock size={16} />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900">Phòng Có Mật Khẩu</h3>
                  <p className="text-[11px] text-slate-500 truncate max-w-[220px]">{passwordPrompt.roomName}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPasswordPrompt(null)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-400"
              >
                <X size={16} />
              </button>
            </div>

            <div className="relative">
              <input
                type={showPromptPasswordText ? 'text' : 'password'}
                autoFocus
                value={passwordInput}
                onChange={e => {
                  setPasswordInput(e.target.value);
                  setPasswordError('');
                }}
                placeholder="Nhập mật khẩu phòng..."
                className="w-full pl-3.5 pr-9 py-2.5 rounded-xl border-2 border-slate-300 focus:border-slate-900 bg-white text-xs font-bold focus:outline-hidden"
              />
              <button
                type="button"
                onClick={() => setShowPromptPasswordText(p => !p)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-900"
              >
                {showPromptPasswordText ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>

            {passwordError && (
              <div className="p-2 rounded-lg bg-rose-50 border border-rose-300 text-xs font-bold text-rose-700">
                {passwordError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPasswordPrompt(null)}
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={deptActionBusy}
                className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs border-2 border-slate-900 shadow-[0_2px_0_#0f172a] cursor-pointer"
              >
                {deptActionBusy
                  ? 'Đang kiểm tra...'
                  : passwordPrompt.intent === 'VISIT'
                  ? '👀 Mở Ghé Thăm'
                  : '🌱 Xác Nhận Vào Phòng'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 3: XÁC NHẬN THOÁT & BIẾN MẤT PHÒNG CÁ NHÂN KHI CHỦ PHÒNG RỜI ĐI */}
      {/* ===================================================================== */}
      {dissolveConfirm && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#fffcf7] border-2 border-slate-900 rounded-2xl shadow-[4px_4px_0px_#0f172a] max-w-md w-full p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 border-2 border-rose-500 flex items-center justify-center text-rose-600 shrink-0">
                <AlertTriangle size={20} />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-black text-slate-900">
                  Xác nhận rời phòng cá nhân — Phòng sẽ biến mất!
                </h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Bạn là người tạo ra phòng cá nhân <strong className="text-slate-900">“{dissolveConfirm.ownedRoomName}”</strong>.
                  Khi người tạo thoát khỏi phòng này (không phải khách thăm), <strong>phòng cá nhân sẽ giải tán và biến mất vĩnh viễn</strong>.
                </p>
              </div>
            </div>

            {dissolveConfirm.kind === 'SWITCH_MAIN' && dissolveConfirm.targetRoom && (
              <div className="p-3 rounded-xl bg-sky-50 border border-sky-300 text-xs text-sky-950 space-y-2">
                <div className="font-bold">
                  💡 Mẹo: Bạn muốn vào xem “{dissolveConfirm.targetRoom.name}” mà KHÔNG mất phòng cá nhân của mình?
                </div>
                <button
                  type="button"
                  disabled={deptActionBusy}
                  onClick={() => {
                    const target = dissolveConfirm.targetRoom!;
                    const pass = dissolveConfirm.targetPassword;
                    setDissolveConfirm(null);
                    void executeVisitRoom({
                      deptId: target.id,
                      inviteCode: target.inviteCode,
                      password: pass,
                      roomName: target.name
                    });
                  }}
                  className="w-full py-2 rounded-xl bg-sky-300 hover:bg-sky-200 text-slate-950 font-black text-xs border-2 border-slate-900 shadow-[0_2px_0_#0f172a] cursor-pointer"
                >
                  👀 Chỉ Ghé Thăm phòng đó (Giữ nguyên phòng cá nhân của tôi)
                </button>
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deptActionBusy}
                onClick={() => setDissolveConfirm(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs cursor-pointer"
              >
                Ở lại phòng của tôi
              </button>
              <button
                type="button"
                disabled={deptActionBusy}
                onClick={() => void handleConfirmDissolveOwnedRoom()}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs border-2 border-slate-950 shadow-[0_2px_0_#000] cursor-pointer"
              >
                {deptActionBusy ? 'Đang xử lý...' : '🗑️ Xác nhận thoát & xóa phòng'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 4: CÀI ĐẶT PHÒNG CÁ NHÂN (DÀNH RIÊNG CHO CHỦ PHÒNG)             */}
      {/* ===================================================================== */}
      {showRoomSettingsModal && gardenData && (
        <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={e => void handleSaveRoomSettings(e)}
            className="bg-[#fffcf7] border-2 border-slate-900 rounded-2xl shadow-[4px_4px_0px_#0f172a] max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <Settings size={17} className="text-amber-600" />
                <h3 className="text-sm font-black text-slate-900">Quản Trị & Mật Khẩu Phòng Cá Nhân</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowRoomSettingsModal(false)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-400"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-black text-slate-800 mb-1">Tên phòng</label>
                <input
                  type="text"
                  value={editRoomName}
                  onChange={e => setEditRoomName(e.target.value)}
                  maxLength={80}
                  className="w-full px-3.5 py-2 rounded-xl border-2 border-slate-300 focus:border-slate-900 bg-white text-xs font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-black text-slate-800 mb-1">Chủ đề phòng</label>
                <div className="grid grid-cols-5 gap-1">
                  {categories.map(cat => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setEditRoomTopic(cat.id)}
                      className={`py-1.5 px-1 rounded-lg border text-[10px] font-bold flex flex-col items-center cursor-pointer ${
                        editRoomTopic === cat.id
                          ? 'bg-[#2d364c] text-amber-300 border-slate-900 font-black'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      <span>{cat.icon}</span>
                      <span>{cat.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-black text-slate-800">
                  Mật khẩu phòng ({gardenData.hasPassword ? 'Đang bật khóa 🔒' : 'Đang mở công khai 🌐'})
                </label>
                <div className="grid grid-cols-3 gap-1.5 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setEditPasswordMode('KEEP')}
                    className={`py-1.5 rounded-lg border cursor-pointer ${
                      editPasswordMode === 'KEEP'
                        ? 'bg-amber-200 border-slate-900 font-black'
                        : 'bg-white border-slate-300'
                    }`}
                  >
                    Giữ nguyên
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditPasswordMode('SET')}
                    className={`py-1.5 rounded-lg border cursor-pointer ${
                      editPasswordMode === 'SET'
                        ? 'bg-amber-200 border-slate-900 font-black'
                        : 'bg-white border-slate-300'
                    }`}
                  >
                    Đặt / Đổi mới
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditPasswordMode('REMOVE')}
                    className={`py-1.5 rounded-lg border cursor-pointer ${
                      editPasswordMode === 'REMOVE'
                        ? 'bg-rose-100 border-rose-500 text-rose-800 font-black'
                        : 'bg-white border-slate-300'
                    }`}
                  >
                    Gỡ mật khẩu
                  </button>
                </div>

                {editPasswordMode === 'SET' && (
                  <input
                    type="text"
                    value={editRoomPassword}
                    onChange={e => setEditRoomPassword(e.target.value)}
                    maxLength={64}
                    placeholder="Nhập mật khẩu mới (từ 3 ký tự)..."
                    className="w-full px-3.5 py-2 rounded-xl border-2 border-slate-300 focus:border-slate-900 bg-white text-xs font-bold"
                  />
                )}
              </div>

              {/* Cài đặt Cây Chung trong phòng (Chủ phòng) */}
              <div className="pt-2 border-t border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-black text-slate-800">🌲 Hiển thị Cây Chung trong phòng</div>
                    <div className="text-[11px] text-slate-500 font-medium">
                      Chủ phòng có quyền bật hoặc tắt cây trang trí của phòng mình.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditTreeEnabled(prev => !prev)}
                    className={`px-3 py-1.5 rounded-xl border-2 border-slate-900 text-xs font-black cursor-pointer shrink-0 ${
                      editTreeEnabled
                        ? 'bg-emerald-400 text-slate-950'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {editTreeEnabled ? 'Đang bật' : 'Đang tắt'}
                  </button>
                </div>

                {editTreeEnabled && (gardenData.availableTreeTypes?.length ?? 0) > 1 && (
                  <div>
                    <label className="block text-[11px] font-black text-slate-800 mb-1">
                      Chọn loại cây hiển thị cho phòng
                    </label>
                    <select
                      value={editTreeTypeId}
                      onChange={e => setEditTreeTypeId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border-2 border-slate-900 bg-white text-xs font-bold"
                    >
                      {gardenData.availableTreeTypes!.map(t => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowRoomSettingsModal(false)}
                className="px-3.5 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={deptActionBusy}
                className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs border-2 border-slate-900 shadow-[0_2px_0_#0f172a] cursor-pointer"
              >
                {deptActionBusy ? 'Đang lưu...' : 'Lưu cài đặt'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 5: XÁC NHẬN ĐUỔI THÀNH VIÊN / KHÁCH KHỎI PHÒNG CÁ NHÂN          */}
      {/* ===================================================================== */}
      {confirmKickTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#fffcf7] border-2 border-slate-900 rounded-2xl shadow-[4px_4px_0px_#0f172a] max-w-sm w-full p-5 space-y-3.5">
            <h3 className="text-sm font-black text-slate-900">
              🚫 Mời {confirmKickTarget.fullName} ra khỏi phòng?
            </h3>
            <p className="text-xs text-slate-600">
              Người dùng này sẽ được đưa ra ngoài sảnh phòng ngay lập tức.
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmKickTarget(null)}
                className="px-3.5 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={Boolean(moderationBusyId)}
                onClick={() => void handleConfirmKickMember()}
                className="px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black border-2 border-slate-950 cursor-pointer"
              >
                Xác nhận đuổi
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL TREO QUẢ CẦU LÊN CÂY THÔNG CHUNG */}
      {hangSlot !== null && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={e => void handleHangOrnament(e)}
            className="bg-[#fffcf7] border-2 border-slate-900 rounded-2xl shadow-[3px_3px_0px_#0f172a] max-w-md w-full p-5"
          >
            <h3 className="text-sm font-black text-slate-900">🎄 Treo quả cầu lên Cây Thông Chung</h3>
            <p className="mt-1 text-xs text-slate-500">
              Chọn một mẫu quả cầu và gửi lời chúc hôm nay (+10 EXP Khu vườn, tối đa 2 quả mỗi người).
            </p>
            <div className="mt-3 grid grid-cols-4 gap-2 max-h-52 overflow-y-auto pr-1">
              {(gardenData?.ornamentCatalog?.length ? gardenData.ornamentCatalog : ORNAMENT_OPTIONS).map(option => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setHangStyle(option.id)}
                  title={option.label}
                  className={`rounded-xl border-2 p-1.5 transition hover:scale-105 cursor-pointer flex flex-col items-center gap-1 ${
                    hangStyle === option.id
                      ? 'border-slate-900 bg-amber-200 shadow-[0_2px_0_#0f172a]'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <img
                    src={ornamentImageUrl(option.id, gardenData?.ornamentCatalog)}
                    alt={option.label}
                    className="mx-auto h-9 w-9 object-contain"
                    style={{ imageRendering: 'pixelated' }}
                  />
                  <span className="text-[10px] font-bold text-slate-700 truncate w-full text-center">
                    {option.label}
                  </span>
                </button>
              ))}
            </div>
            <label htmlFor="ornament-wish" className="mt-3 block text-[11px] font-bold text-slate-700">
              Lời chúc của bạn ({hangWish.length}/80)
            </label>
            <textarea
              id="ornament-wish"
              value={hangWish}
              onChange={e => setHangWish(e.target.value.slice(0, 80))}
              rows={2}
              autoFocus
              placeholder="VD: Chúc team pass deadline thành công!"
              className="mt-1 w-full p-2.5 border-2 border-slate-300 focus:border-slate-900 rounded-xl text-xs focus:outline-hidden"
            />
            {hangError && (
              <p role="alert" className="mt-2 rounded-lg border border-rose-300 bg-rose-50 p-2 text-xs font-bold text-rose-700">
                {hangError}
              </p>
            )}
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setHangSlot(null)}
                className="px-3.5 py-1.5 bg-slate-100 text-slate-700 text-xs font-bold rounded-xl hover:bg-slate-200 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={ornamentBusy || !hangWish.trim()}
                className="px-3.5 py-1.5 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 border-2 border-slate-900 shadow-[0_2px_0_#0f172a] text-xs font-black rounded-xl cursor-pointer"
              >
                {ornamentBusy ? 'Đang treo...' : 'Treo lên cây 🎄'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL TẶNG QUÀ ĐỒNG NGHIỆP */}
      {selectedPetToGift && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#fffcf7] border-2 border-slate-900 rounded-2xl shadow-[3px_3px_0px_#0f172a] max-w-sm w-full p-5">
            <h3 className="text-sm font-black text-slate-900 mb-1">
              🎁 Tặng quà cho bé cưng của {selectedPetToGift.ownerName}
            </h3>
            <p className="text-xs text-slate-500 mb-3">
              Gửi một món ăn ngon giúp thú cưng đồng nghiệp vui vẻ hơn và cộng +20 EXP cho Khu Vườn!
            </p>
            <textarea
              value={giftMessage}
              onChange={e => setGiftMessage(e.target.value)}
              className="w-full p-2.5 border-2 border-slate-300 rounded-xl text-xs mb-4 focus:outline-hidden"
              rows={2}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelectedPetToGift(null)}
                className="px-3.5 py-1.5 bg-slate-100 text-slate-700 text-xs font-bold rounded-xl cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => void handleSendGift()}
                className="px-3.5 py-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 border-2 border-slate-900 shadow-[0_2px_0_#0f172a] text-xs font-black rounded-xl cursor-pointer"
              >
                Gửi Quà 🎁
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CHỌN BỐI CẢNH KHU VƯỜN */}
      {showBgSelector && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#fffcf7] border-2 border-slate-900 rounded-2xl shadow-[3px_3px_0px_#0f172a] max-w-2xl w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-black text-slate-900">🖼️ Chọn bối cảnh khu vườn phòng</h3>
              <button
                type="button"
                onClick={() => setShowBgSelector(false)}
                className="p-1 hover:bg-slate-100 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X size={16} />
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[60vh] overflow-y-auto p-1">
              {backgrounds.map(bg => (
                <div
                  key={bg.id}
                  onClick={() => void handleChangeBackground(bg.id)}
                  className={`border-2 rounded-2xl p-2.5 cursor-pointer transition-all hover:scale-102 ${
                    gardenData?.background?.id === bg.id
                      ? 'border-slate-900 bg-amber-100/70 shadow-[2px_2px_0px_#0f172a]'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <BackgroundThumb
                    imageUrl={bg.imageUrl}
                    thumbnailUrl={bg.thumbnailUrl}
                    name={bg.name}
                    animationFrames={bg.animationFrames}
                    animationFps={bg.animationFps}
                    animationColumns={bg.animationColumns}
                    animationRows={bg.animationRows}
                    className="h-24 w-full rounded-xl"
                  />
                  <div className="mt-2 text-xs font-bold text-slate-800 truncate">{bg.name}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
