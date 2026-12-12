/* ======================= 二次开发扩展 API (window.FurnishAPI) ======================= */
(() => {
  const listeners = new Map();
  window._emitFurnish = (event, payload) => {
    const set = listeners.get(event);
    if (!set || !set.size) return;
    const snapshot = typeof payload === 'object' && payload !== null ? structuredClone(payload) : payload;
    for (const fn of set){
      try { fn(snapshot); } catch (err) { console.error('[FurnishAPI]', event, err); }
    }
  };

  window.FurnishAPI = {
    version: '2.1.0',

    // 事件订阅：'change' | 'planChange' | 'themeChange' | 'langChange'
    on(event, fn){
      if (typeof fn !== 'function') return () => {};
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(fn);
      return () => listeners.get(event)?.delete(fn);
    },
    off(event, fn){
      listeners.get(event)?.delete(fn);
    },

    // 户型查询与切换
    getPlan: () => structuredClone(PLAN),
    listPlans: () => PLANS.map(p => ({id: p.id, name: p.name, en: p.en, isDraft: !!p.draft, netArea: +netOf(p).toFixed(2)})),
    setPlan: id => setPlan(id),

    // 动态注册声明式户型或工作台草稿户型
    registerPlan(planDef, switchNow = false){
      if (!planDef || typeof planDef.id !== 'string' || !Array.isArray(planDef.walls) || !Array.isArray(planDef.rooms) || !planDef.bounds)
        throw new Error('Invalid plan definition: requires id, walls, rooms, and bounds');
      const idx = PLANS.findIndex(p => p.id === planDef.id);
      const normalized = {wins: [], doors: [], slides: [], dims: [], defaults: [], en: planDef.name, ...structuredClone(planDef)};
      if (idx >= 0) PLANS[idx] = normalized; else PLANS.push(normalized);
      buildPlanList();
      if (switchNow) setPlan(normalized.id);
      return normalized.id;
    },
    registerDraft(draftDef, switchNow = false){
      const p = registerDraft(structuredClone(draftDef));
      save(); buildPlanList();
      if (switchNow) setPlan(p.id);
      return p.id;
    },

    // 方案状态读写与撤销/重做
    getState: () => structuredClone(state),
    setState(patchOrWork){
      if (!patchOrWork || typeof patchOrWork !== 'object') throw new Error('Expected state object');
      const before = snap();
      const merged = {...structuredClone(state), ...structuredClone(patchOrWork)};
      state = fixWork(merged, PLAN);
      store.work[PLAN.id] = state;
      ui.sel = null;
      commit(before);
      renderAll();
      return structuredClone(state);
    },
    undo: () => undo(),
    redo: () => redo(),

    // 主题、语言与视图控制
    getTheme: () => curTheme(),
    setTheme: t => (t === 'dark' || t === 'light') && setTheme(t),
    getLang: () => LANG,
    setLang: l => ['zh', 'zht', 'en'].includes(l) && setLang(l),
    getView: () => viewMode,
    setView: m => ['2d','3d','split'].includes(m) && setView(m),

    // 预算粗估、连通空间与自定义工程增项
    getBudget: (work = state) => structuredClone(budget(work)),
    getMergedZones: (work = state) => mergedZones(work).map(z => ({
      ids: [...z.ids],
      names: z.rooms.map(r => (work.rooms?.[r.id]?.name || r.name)),
      area: +z.area.toFixed(2)
    })),
    addQuoteExtra({name, mode = 'fixed', qty = 1, unit = '项', price = 0} = {}){
      if (typeof name !== 'string' || !name.trim()) throw new Error('Extra item requires a non-empty name');
      const item = {
        id: uid(),
        name: name.trim().slice(0, 40),
        mode: ['fixed', 'netArea', 'paintArea', 'demLen'].includes(mode) ? mode : 'fixed',
        qty: Number.isFinite(+qty) && +qty >= 0 ? +qty : 1,
        unit: typeof unit === 'string' && unit.trim() ? unit.trim().slice(0, 10) : '项',
        price: Number.isFinite(+price) && +price >= 0 ? +price : 0,
      };
      mutate(() => { (state.extras ||= []).push(item); });
      return structuredClone(item);
    },
    removeQuoteExtra(id){
      mutate(() => { state.extras = (state.extras || []).filter(e => e.id !== id); });
    },

    // 动态注册家具目录项与一键配色风格
    registerFurniture(categoryZh, itemTuple, opts = {}){
      if (typeof categoryZh !== 'string' || !categoryZh.trim()) throw new Error('categoryZh is required');
      if (!Array.isArray(itemTuple) || itemTuple.length < 6)
        throw new Error('itemTuple must be [type, nameZh, w, d, color, price, h?]');
      const tuple = [...itemTuple];
      if (opts.categoryEn) NAMES_EN[categoryZh] = opts.categoryEn;
      if (opts.nameEn) NAMES_EN[tuple[1]] = opts.nameEn;
      let cat = LIB.find(c => c.cat === categoryZh);
      if (!cat){ cat = {cat: categoryZh, items: []}; LIB.push(cat); }
      cat.items.push(tuple);
      TYPE_PRICE[tuple[0]] ??= tuple[5];
      buildCats(); buildLib();
      return tuple;
    },
    registerStyle(styleDef){
      if (!styleDef || !styleDef.id || !styleDef.zh || !Array.isArray(styleDef.floor) || styleDef.floor.length < 2)
        throw new Error('styleDef requires id, zh, soft, wood, textile, pop, and floor:[liveMat, bedMat]');
      const s = {en: styleDef.zh, ...structuredClone(styleDef)};
      const idx = STYLES.findIndex(x => x.id === s.id);
      if (idx >= 0) STYLES[idx] = s; else STYLES.push(s);
      renderPanel();
      return s.id;
    },

    // 方案导入导出（JSON 对象 / 字符串）
    exportJSON: () => ({
      ...structuredClone(state),
      plan: PLAN.id,
      name: PLAN.name,
      ...(PLAN.draft ? {draft: structuredClone(PLAN.draft)} : {})
    }),
    importJSON(input){
      const s = typeof input === 'string' ? JSON.parse(input) : structuredClone(input);
      if (!s || !Array.isArray(s.furniture) || s.furniture.length > 2000) throw new Error('Invalid design JSON');
      if (s.draft){ s.plan = registerDraft(s.draft).id; delete s.draft; buildPlanList(); }
      if (s.plan && s.plan !== PLAN.id && PLANS.some(p => p.id === s.plan)) setPlan(s.plan);
      delete s.plan; delete s.name;
      const before = snap();
      state = fixWork(s, PLAN);
      store.work[PLAN.id] = state;
      ui.sel = null;
      commit(before);
      renderAll();
      return structuredClone(state);
    },
  };

  // Web / PWA 部署环境下注册离线缓存（file:// 本地直开时不触发，避免控制台报错）
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)){
    addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
  }
})();
