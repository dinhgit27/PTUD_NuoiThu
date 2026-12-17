import axios from 'axios';

function getApiBaseUrl(): string {
  if (typeof window !== 'undefined') {
    if (window.location.protocol === 'file:') {
      return 'http://localhost:4000/api';
    }
  }
  return '/api';
}

export const apiClient = axios.create({
  baseURL: getApiBaseUrl(),
  headers: {
    'Content-Type': 'application/json'
  }
});

// Attach Authorization Bearer Token
apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem('officepet_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export const api = {
  // --- Auth ---
  register: (data: any) => apiClient.post('/auth/register', data),
  requestRegisterOtp: (email: string) => apiClient.post('/auth/request-register-otp', { email }),
  login: (data: any) => apiClient.post('/auth/login', data),
  requestOtp: (email: string) => apiClient.post('/auth/request-otp', { email }),
  verifyOtp: (email: string, otp: string) => apiClient.post('/auth/verify-otp', { email, otp }),
  requestPasswordReset: (email: string) => apiClient.post('/auth/forgot-password', { email }),
  resetPasswordWithOtp: (data: { email: string; otp: string; password: string }) => apiClient.post('/auth/reset-password-otp', data),
  resetPassword: (token: string, password: string) => apiClient.post('/auth/reset-password', { token, password }),
  getMe: () => apiClient.get('/auth/me'),
  updateProfile: (data: any) => apiClient.patch('/auth/profile', data),
  uploadAvatar: (formData: FormData) =>
    apiClient.post('/auth/avatar', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    }),

  // --- Departments ---
  getPublicDepartments: (params?: string | { type?: string; theme?: string; search?: string; q?: string }) => {
    if (typeof params === 'string') {
      return apiClient.get('/departments/public', {
        params: params !== 'ALL' ? { type: params, theme: params } : undefined
      });
    }
    return apiClient.get('/departments/public', { params });
  },
  createDepartment: (
    nameOrData:
      | string
      | {
          name: string;
          roomType?: string;
          themeId?: string;
          password?: string;
          isPersonal?: boolean;
          confirmDissolveCurrent?: boolean;
        },
    themeId?: string,
    isPersonal?: boolean,
    password?: string,
    confirmDissolveCurrent?: boolean
  ) => {
    if (typeof nameOrData === 'string') {
      return apiClient.post('/departments', {
        name: nameOrData,
        themeId: themeId || 'WORK',
        roomType: themeId || 'WORK',
        password: password || undefined,
        isPersonal: Boolean(isPersonal ?? true),
        confirmDissolveCurrent: Boolean(confirmDissolveCurrent)
      });
    }
    return apiClient.post('/departments', nameOrData);
  },
  joinDepartment: (
    inviteCode?: string,
    deptId?: string,
    options?: { password?: string; confirmDissolveOwned?: boolean }
  ) =>
    apiClient.post('/departments/join', {
      inviteCode,
      deptId,
      password: options?.password,
      confirmDissolveOwned: options?.confirmDissolveOwned
    }),
  visitDepartment: (data: { deptId?: string; inviteCode?: string; password?: string }) =>
    apiClient.post('/departments/visit', data),
  unvisitDepartment: (deptId: string) => apiClient.post('/departments/unvisit', { deptId }),
  joinHotDepartment: (theme: string, query?: string) =>
    apiClient.post('/departments/join-hot', { theme, query }),
  likeDepartment: (deptId?: string) => apiClient.post('/departments/like', { deptId }),
  leaveDepartment: (options?: { deptId?: string; confirmDissolve?: boolean }) =>
    apiClient.post('/departments/leave', options || {}),
  assignRoomRole: (deptId: string, targetUserId: string, role: 'DEPUTY' | 'MEMBER') =>
    apiClient.post(`/departments/${deptId}/role`, { targetUserId, role }),
  kickRoomMember: (deptId: string, targetUserId: string) =>
    apiClient.post(`/departments/${deptId}/kick`, { targetUserId }),
  updateRoomSettings: (
    deptId: string,
    data: {
      name?: string;
      themeId?: string;
      password?: string | null;
      removePassword?: boolean;
      treeEnabled?: boolean;
      treeTypeId?: string | null;
    }
  ) => apiClient.patch(`/departments/${deptId}/settings`, data),
  getDepartmentMembers: (deptId?: string) =>
    apiClient.get('/departments/members', { params: deptId ? { deptId } : undefined }),
  getDepartmentMessages: (deptId?: string) =>
    apiClient.get('/departments/messages', { params: deptId ? { deptId } : undefined }),
  sendDepartmentMessage: (content: string, deptId?: string) =>
    apiClient.post('/departments/messages', { content, deptId }),

  // --- Friends & Direct Messaging ---
  getFriends: () => apiClient.get('/friends'),
  searchUsers: (q: string) => apiClient.get('/friends/search', { params: { q } }),
  addFriend: (friendId: string) => apiClient.post('/friends/request', { friendId }),
  removeFriend: (friendId: string) => apiClient.delete(`/friends/${friendId}`),
  getDirectMessages: (friendId: string) => apiClient.get(`/friends/${friendId}/messages`),
  sendDirectMessage: (friendId: string, content: string) => apiClient.post(`/friends/${friendId}/messages`, { content }),

  // --- Pet ---
  getPet: () => apiClient.get('/pet'),
  getPetTypes: () => apiClient.get('/pet/types'),
  selectPet: (data: { typeId: string; name?: string }) => apiClient.post('/pet/select', data),
  renamePet: (name: string) => apiClient.patch('/pet/name', { name }),
  feedPet: () => apiClient.post('/pet/feed'),
  strokePet: () => apiClient.post('/pet/pet'),
  drinkPet: () => apiClient.post('/pet/drink'),
  levelUpPet: () => apiClient.post('/pet/level-up'),
  setPetState: (state: string) => apiClient.post('/pet/state', { state }),
  setPetMode: (mode: 'STRICT' | 'RELAXED') => apiClient.post('/pet/mode', { mode }),
  updateTransform: (data: any) => apiClient.patch('/pet/transform', data),
  finishSession: (data: any) => apiClient.post('/pet/session/finish', data),
  getSessionStats: () => apiClient.get('/pet/sessions'),
  setDailyGoal: (targetHours: number) => apiClient.post('/pet/daily-goal', { targetHours }),
  chatWithAI: (
    message: string,
    fastVoice?: boolean,
    options?: { voiceReasoning?: boolean; clientLocalNow?: string }
  ) => apiClient.post('/pet/chat', { message, fastVoice, ...options }),
  transcribeAudio: (audio: string, mimeType?: string) =>
    apiClient.post<{ transcript: string; sttEngine?: string }>('/pet/stt', { audio, mimeType }),
  getChatHistory: () => apiClient.get('/pet/chat/history'),
  clearChatHistory: () => apiClient.delete('/pet/chat/history'),
  getAIBrain: () => apiClient.get('/pet/ai-brain'),
  updateAIBrainConfig: (data: {
    customPersona?: string;
    intelligenceMode?: 'DEEP_REASONING' | 'BALANCED' | 'CREATIVE';
    autoLearnMemory?: boolean;
    customGeminiKey?: string;
  }) => apiClient.post('/pet/ai-brain/config', data),
  trainAIBrain: (data: {
    category: 'QA_PAIR' | 'MEMORY_FACT' | 'KNOWLEDGE_DOC';
    triggerInput: string;
    idealResponse: string;
  }) => apiClient.post('/pet/ai-brain/train', data),
  deleteAITrainingItem: (id: string) => apiClient.delete(`/pet/ai-brain/train/${id}`),
  checkMood: (score: number, note?: string) => apiClient.post('/pet/mood', { score, note }),
  getLeaderboard: () => apiClient.get('/pet/leaderboard'),

  // --- Garden ---
  getGarden: (deptId?: string) => apiClient.get('/garden', { params: deptId ? { deptId } : undefined }),
  getGardenBackgrounds: () => apiClient.get('/garden/backgrounds'),
  setGardenBackground: (backgroundId: string, deptId?: string) =>
    apiClient.post('/garden/background', { backgroundId, deptId }),
  waterGarden: (deptId?: string) => apiClient.post('/garden/water', { deptId }),
  sendGardenHearts: (deptId?: string) => apiClient.post('/garden/heart', { deptId }),
  hangGardenOrnament: (data: { style: string; slot: number; wish: string; deptId?: string }) =>
    apiClient.post('/garden/ornaments', data),
  removeGardenOrnament: (ornamentId: string) => apiClient.delete(`/garden/ornaments/${ornamentId}`),
  blessGardenOrnament: (ornamentId: string, deptId?: string) =>
    apiClient.post(`/garden/ornaments/${ornamentId}/bless`, { deptId }),
  sendGift: (data: { receiverId: string; itemId: string; message?: string; deptId?: string }) =>
    apiClient.post('/garden/gift', data),

  // --- Shop ---
  getShop: () => apiClient.get('/shop'),
  buyShopItem: (itemId: string) => apiClient.post('/shop/buy', { itemId }),
  buyShopPet: (petTypeId: string) => apiClient.post('/shop/buy-pet', { petTypeId }),
  buyShopBackground: (backgroundId: string) => apiClient.post('/shop/buy-background', { backgroundId }),
  useShopItem: (userItemId: string) => apiClient.post('/shop/use', { userItemId }),
  equipShopItem: (userItemId: string, equipped: boolean) =>
    apiClient.post('/shop/equip', { userItemId, equipped }),

  // --- Music ---
  getLofiTracks: () => apiClient.get('/music/lofi'),
  searchMusic: (q?: string) => apiClient.get('/music/search', { params: { q } }),
  selectMusic: (track: any) => apiClient.post('/music/select', { track }),
  getMusicPreferences: () => apiClient.get('/music/preferences'),
  saveMusicPreferences: (data: { favorites?: string[]; listenHistory?: any[] }) =>
    apiClient.post('/music/preferences', data),
  getMusicLibrary: () => apiClient.get('/music/library'),
  saveMusicLibrary: (data: { watchHistory?: any[]; favoriteTracks?: any[]; searchHistory?: string[] }) =>
    apiClient.post('/music/library', data),

  // --- Quests ---
  getQuests: () => apiClient.get('/quests'),
  getQuestMilestones: () => apiClient.get('/quests/milestones'),
  claimQuestMilestone: (tier: number) => apiClient.post(`/quests/milestones/${tier}/claim`),
  claimQuest: (id: string) => apiClient.post(`/quests/${id}/claim`),
  recordQuestAction: (actionType: string, count: number = 1) => apiClient.post('/quests/action', { actionType, count }),

  // --- Admin ---
  generateSprite: (data: { prompt: string; name: string; description?: string; naturalAspectRatio?: number }) =>
    apiClient.post('/admin/sprite/generate', data),
  importSpriteSheet: (formData: FormData) =>
    apiClient.post('/admin/sprite/import-sheet', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    }),
  createPetFromActions: (formData: FormData) =>
    apiClient.post('/admin/sprite/create-by-actions', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    }),
  updateFrameConfig: (id: string, data: any) => apiClient.patch(`/admin/sprite/${id}/config`, data),
  updatePetTypeDetails: (id: string, data: { name: string; description: string }) =>
    apiClient.patch(`/admin/sprite/${id}/details`, data),
  publishSprite: (id: string, isActive: boolean) => apiClient.patch(`/admin/sprite/${id}/publish`, { isActive }),
  getAdminSprites: () => apiClient.get('/admin/sprites'),
  deletePet: (id: string) => apiClient.delete(`/admin/sprites/${id}`),
  getAdminBackgrounds: () => apiClient.get('/admin/backgrounds'),
  addAdminBackground: (data: {
    name: string;
    imageUrl: string;
    description?: string;
    isRecommended?: boolean;
    animationFrames?: number;
    animationFps?: number;
    animationColumns?: number;
    animationRows?: number;
  }) => apiClient.post('/admin/backgrounds', data),
  uploadAdminBackground: (data: FormData) => apiClient.post('/admin/backgrounds', data, {
    headers: { 'Content-Type': 'multipart/form-data' }
  }),
  deleteAdminBackground: (id: string) => apiClient.delete(`/admin/backgrounds/${id}`),
  updateAdminBackgroundAnimation: (id: string, data: {
    animationFrames: number;
    animationFps: number;
    animationColumns?: number;
    animationRows?: number;
  }) =>
    apiClient.patch(`/admin/backgrounds/${id}/animation`, data),
  updateAdminBackgroundShop: (id: string, data: { expPrice: number; isActive: boolean }) =>
    apiClient.patch(`/admin/backgrounds/${id}/shop`, data),
  recommendBackground: (id: string, isRecommended: boolean) => apiClient.patch(`/admin/backgrounds/${id}/recommend`, { isRecommended }),
  getSystemStats: () => apiClient.get('/admin/stats'),
  getAdminAnalytics: () => apiClient.get('/admin/analytics'),
  getAdminOverview: () => apiClient.get('/admin/overview'),
  runLoadTest1000: () => apiClient.post('/admin/load-test-1000'),
  getAdminUsers: (params: { page?: number; pageSize?: number; search?: string; role?: string; status?: string } = {}) =>
    apiClient.get('/admin/users', { params }),
  getUserViolations: (id: string) => apiClient.get(`/admin/users/${id}/violations`),
  updateUserRole: (id: string, role: 'ADMIN' | 'USER') => apiClient.patch(`/admin/users/${id}/role`, { role }),
  toggleUserStatus: (id: string, status: string) => apiClient.patch(`/admin/users/${id}/status`, { status }),
  getAdminShopItems: () => apiClient.get('/admin/shop/items'),
  createAdminShopItem: (data: FormData) => apiClient.post('/admin/shop/items', data, {
    headers: { 'Content-Type': 'multipart/form-data' }
  }),
  createSkinFromActions: (formData: FormData) =>
    apiClient.post('/admin/skins/create-by-actions', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    }),
  importSkinSpriteSheet: (formData: FormData) =>
    apiClient.post('/admin/skins/import-sheet', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    }),
  createItemFromActions: (formData: FormData) =>
    apiClient.post('/admin/items/create-by-actions', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    }),
  importItemSpriteSheet: (formData: FormData) =>
    apiClient.post('/admin/items/import-sheet', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    }),
  deleteAdminShopItem: (id: string) => apiClient.delete(`/admin/shop/items/${id}`),
  updateAdminShopItem: (id: string, data: {
    expPrice?: number;
    isAvailable?: boolean;
    itemType?: string;
    equipSlot?: string;
    effect?: string;
    effectValue?: number;
    compatiblePetIds?: string[] | null;
  }) => apiClient.patch(`/admin/shop/items/${id}`, data),
  uploadItemPetSheet: (id: string, formData: FormData) =>
    apiClient.post(`/admin/shop/items/${id}/sheet`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    }),
  deleteItemPetSheet: (id: string, petTypeId: string) =>
    apiClient.delete(`/admin/shop/items/${id}/sheet/${petTypeId}`),
  getAdminShopPets: () => apiClient.get('/admin/shop/pets'),
  updateAdminShopPet: (id: string, data: { isShopEnabled: boolean; expPrice: number }) =>
    apiClient.patch(`/admin/shop/pets/${id}`, data),
  getAuditLogs: () => apiClient.get('/admin/audit-logs'),

  // --- Admin Quests ---
  getAdminQuests: () => apiClient.get('/admin/quests'),
  createAdminQuest: (data: {
    title: string;
    description: string;
    category: string;
    actionType: string;
    targetCount: number;
    rewardExp: number;
    rewardItemId?: string | null;
    isActive?: boolean;
  }) => apiClient.post('/admin/quests', data),
  updateAdminQuest: (id: string, data: {
    title?: string;
    description?: string;
    category?: string;
    actionType?: string;
    targetCount?: number;
    rewardExp?: number;
    rewardItemId?: string | null;
    isActive?: boolean;
  }) => apiClient.put(`/admin/quests/${id}`, data),
  toggleAdminQuest: (id: string) => apiClient.patch(`/admin/quests/${id}/toggle`),
  deleteAdminQuest: (id: string) => apiClient.delete(`/admin/quests/${id}`),

  // --- Admin Garden Trees & Ornaments ---
  getAdminGardenTrees: () => apiClient.get('/admin/garden-trees'),
  toggleAdminGardenTreeFeature: (enabled: boolean) =>
    apiClient.patch('/admin/garden-trees/toggle', { enabled }),
  createAdminTreeType: (formData: FormData) =>
    apiClient.post('/admin/garden-trees/types', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    }),
  updateAdminTreeType: (
    id: string,
    data: { isActive?: boolean; isDefault?: boolean; name?: string; description?: string }
  ) => apiClient.patch(`/admin/garden-trees/types/${id}`, data),
  deleteAdminTreeType: (id: string) => apiClient.delete(`/admin/garden-trees/types/${id}`),
  createAdminOrnament: (formData: FormData) =>
    apiClient.post('/admin/garden-trees/ornaments', formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    }),
  updateAdminOrnament: (id: string, data: { isActive?: boolean; label?: string }) =>
    apiClient.patch(`/admin/garden-trees/ornaments/${id}`, data),
  deleteAdminOrnament: (id: string) => apiClient.delete(`/admin/garden-trees/ornaments/${id}`),
};
