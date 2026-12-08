export type Locale = 'fa' | 'en';

export interface Translations {
  dir: 'rtl' | 'ltr';
  brand: string;
  tagline: string;
  lobby: {
    badge: string;
    heroTitle: string;
    heroSubtitle: string;
    nameLabel: string;
    namePlaceholder: string;
    roomLabel: string;
    roomPlaceholder: string;
    randomRoom: string;
    mapLabel: string;
    avatarLabel: string;
    micReady: string;
    micOff: string;
    camReady: string;
    camOff: string;
    demoToggleTitle: string;
    demoToggleDesc: string;
    joinBtn: string;
    joining: string;
    onlineInRoom: (n: number) => string;
    newRoomHint: string;
    headphoneTip: string;
    featureSpatial: string;
    featureWalls: string;
    featureFree: string;
    previewNoCam: string;
    permissionHint: string;
  };
  maps: {
    classroom: { name: string; desc: string };
    studio: { name: string; desc: string };
    garden: { name: string; desc: string };
    blank: { name: string; desc: string };
  };
  topbar: {
    copyInvite: string;
    copied: string;
    peopleCount: (n: number) => string;
    openFloor: string;
    privateBadge: string;
    stageBadge: string;
    reconnecting: string;
    connected: string;
    offline: string;
    demoActive: string;
  };
  dock: {
    micOn: string;
    micOff: string;
    camOn: string;
    camOff: string;
    shareScreen: string;
    stopShare: string;
    react: string;
    raiseHand: string;
    lowerHand: string;
    demoAudio: string;
    chat: string;
    people: string;
    settings: string;
    leave: string;
    sitHint: string;
    standHint: string;
    pttActive: string;
    controlsHint: string;
  };
  panel: {
    peopleTab: string;
    chatTab: string;
    you: string;
    demoTag: string;
    walkTo: string;
    wave: string;
    audible: string;
    muffled: string;
    silent: string;
    sameRoom: string;
    broadcast: string;
    volume: string;
    metersAway: (m: number) => string;
    statusAvailable: string;
    statusBusy: string;
    statusAway: string;
    noOthersTitle: string;
    noOthersDesc: string;
    enableDemoCta: string;
    scopeNearby: string;
    scopeZone: string;
    scopeAll: string;
    chatPlaceholderNearby: string;
    chatPlaceholderZone: string;
    chatPlaceholderAll: string;
    noMessages: string;
    send: string;
    emptyZoneTag: string;
    nearbyOnlyTip: string;
    zoneOnlyTip: string;
    everyoneTip: string;
  };
  settings: {
    title: string;
    audioSection: string;
    micDevice: string;
    speakerVolume: string;
    hearingRadius: string;
    headTracking: string;
    headTrackingDesc: string;
    wallOcclusion: string;
    wallOcclusionDesc: string;
    visualSection: string;
    showHearingRing: string;
    showAcousticRays: string;
    showAcousticRaysDesc: string;
    showMiniMap: string;
    spaceSection: string;
    switchMap: string;
    switchMapDesc: string;
    shortcutsTitle: string;
    shortcutMove: string;
    shortcutClick: string;
    shortcutMic: string;
    shortcutPtt: string;
    shortcutCam: string;
    shortcutHand: string;
    shortcutSit: string;
    shortcutJump: string;
    shortcutReact: string;
    networkTitle: string;
    stunOnly: string;
    turnReady: string;
    close: string;
    defaultDevice: string;
  };
  video: {
    sharingScreen: (name: string) => string;
    expand: string;
    minimize: string;
    nearbyVideos: string;
  };
  toasts: {
    copiedLink: string;
    wavedAtYou: (name: string) => string;
    walkToPerson: string;
    waveSent: (name: string) => string;
    enteredPrivate: (zone: string) => string;
    enteredStage: (zone: string) => string;
    leftZone: string;
    mapChanged: (name: string, map: string) => string;
    mapUpdated: (name: string) => string;
    worldSaved: (name: string) => string;
    worldLoaded: (name: string) => string;
    worldImported: string;
    worldImportFailed: string;
    worldExported: (fileName: string) => string;
    worldImportedNamed: (title: string, walls: number, furniture: number) => string;
    webglFallback: string;
    micDenied: string;
    camDenied: string;
    screenDenied: string;
    demoEnabled: string;
    demoDisabled: string;
    audioResumed: string;
    roomFull: string;
  };
  telemetry: {
    left: string;
    right: string;
    center: string;
    behindWall: string;
    demoBanner: string;
    demoStop: string;
    recenter: string;
    zoomIn: string;
    zoomOut: string;
    camOrbit: string;
    camFirstPerson: string;
    view2D: string;
    view3D: string;
    rotateCamHint: string;
    fpCamHint: string;
    fpPointerLocked: string;
  };
  builder: {
    toggleBtn: string;
    doneBtn: string;
    title: string;
    subtitle: string;
    toolSelect: string;
    toolRoom: string;
    toolWall: string;
    toolPlaster: string;
    plasterModeApply: string;
    plasterModeScrape: string;
    plasterBandLabel: string;
    plasterBandFull: string;
    plasterBandLower: string;
    plasterBandUpper: string;
    plasterBandCustom: string;
    plasterColorLabel: string;
    plasterSideFront: string;
    plasterSideBack: string;
    plasterFillFullHint: string;
    plasterClearWall: string;
    plasterPatchCount: (n: number) => string;
    plasterAppliedToast: string;
    plasterScrapedToast: string;
    hintPlaster: string;
    toolFurniture: string;
    toolSeat: string;
    toolZone: string;
    toolFloor: string;
    toolErase: string;
    catArch: string;
    catSchool: string;
    catTables: string;
    catSeating: string;
    catPantry: string;
    catNature: string;
    catDecor: string;
    autoSeatsLabel: string;
    framedWindowLabel: string;
    doorAutoCutTip: string;
    windowAutoCutTip: string;
    stairsWalkTip: string;
    tallStairsTip: string;
    roofCanopyTip: string;
    floor1Btn: string;
    floor2Btn: string;
    toggleUpperShow: string;
    toggleUpperHide: string;
    wallColorLabel: string;
    wallColorAuto: string;
    wallHeightLabel: string;
    downloadMapBtn: string;
    loadMapFileBtn: string;
    mapTitlePlaceholder: string;
    lobbyImportFileBtn: string;
    scratchImportFileBtn: string;
    onFloor2Badge: string;
    wallAngleSnapLabel: string;
    wallChainLabel: string;
    eraseFilterLabel: string;
    eraseAll: string;
    snapFree: string;
    camTopDown: string;
    camIso: string;
    camCenter: string;
    openWorldBadge: string;
    windowCutToast: string;
    roomDoorSide: string;
    doorSouth: string;
    doorNorth: string;
    doorEast: string;
    doorWest: string;
    doorNone: string;
    roomWithDoorFrame: string;
    roomWithWindows: string;
    roomWithPrivateZone: string;
    roomAutoMerge: string;
    roomFloorLabel: string;
    roomFullLabel: string;
    roomCornerBadge: string;
    roomCornerHover: string;
    wallWillOpen: string;
    wallOpenedToast: (count: number) => string;
    duplicateBtn: string;
    resizeWidth: string;
    resizeDepth: string;
    newScratchBtn: string;
    clearAllZero: string;
    scratchModalTitle: string;
    scratchModalSubtitle: string;
    scratchNameLabel: string;
    scratchNamePlaceholder: string;
    scratchLayoutLabel: string;
    scratchLayoutEmpty: string;
    scratchLayoutEmptyDesc: string;
    scratchLayoutLot: string;
    scratchLayoutLotDesc: string;
    scratchLayoutShell: string;
    scratchLayoutShellDesc: string;
    scratchGroundLabel: string;
    scratchGroundGrass: string;
    scratchGroundTerrazzo: string;
    scratchGroundStone: string;
    scratchGroundOak: string;
    scratchIncludeBot: string;
    scratchCancel: string;
    scratchCreateBtn: string;
    lobbyScratchBtn: string;
    lobbySavedHint: string;
    boardGreen: string;
    boardWhite: string;
    boardSmart: string;
    wallMaterial: string;
    colorLabel: string;
    rotate: string;
    gridSnap: string;
    undo: string;
    redo: string;
    deleteSelected: string;
    zoneKindPrivate: string;
    zoneKindStage: string;
    zoneNameLabel: string;
    zoneNamePlaceholder: string;
    lightingLabel: string;
    lightDay: string;
    lightSunset: string;
    lightNight: string;
    seatOffice: string;
    seatStool: string;
    seatWood: string;
    worldSection: string;
    worldNamePlaceholder: string;
    saveLocal: string;
    savedWorlds: string;
    noSavedWorlds: string;
    loadBtn: string;
    exportJson: string;
    importJson: string;
    starterTemplate: string;
    resetTemplate: string;
    clearRoom: string;
    hintSelect: string;
    hintRoom: string;
    hintWall: string;
    hintFurniture: string;
    hintSeat: string;
    hintZone: string;
    hintFloor: string;
    hintErase: string;
    liveSyncNote: string;
  };
}

export const translations: Record<Locale, Translations> = {
  fa: {
    dir: 'rtl',
    brand: 'OpenFloor',
    tagline: 'میتینگ آنلاین در دنیای سه‌بعدی با قابلیت ساخت محیط دلخواه',
    lobby: {
      badge: 'کاملاً رایگان · دنیای ۳بعدی + طراح محیط · WebRTC P2P',
      heroTitle: 'محیط سه‌بعدی خودت رو بساز و مثل دنیای واقعی حرف بزن.',
      heroSubtitle:
        'دیوار و اتاق و وسایل دلخواهت رو بچین؛ هر کس هر جا بایسته صداش دقیقاً از همون سمت و فاصله میاد، پشت دیوار خفه می‌شه و داخل اتاق‌ها کاملاً خصوصی.',
      nameLabel: 'نام شما',
      namePlaceholder: 'مثلاً آرش، سارا، یاسین...',
      roomLabel: 'کد یا نام فضا',
      roomPlaceholder: 'main-studio',
      randomRoom: 'فضای جدید',
      mapLabel: 'محیط نقشه',
      avatarLabel: 'رنگ و نشان آواتار',
      micReady: 'میکروفون روشن',
      micOff: 'میکروفون خاموش',
      camReady: 'دوربین روشن',
      camOff: 'دوربین خاموش',
      demoToggleTitle: 'منابع صدای آزمایشی (تست تنها با هدفون)',
      demoToggleDesc: 'گرامافون کافه، چشمه و دو همکار تستی برای امتحان چپ/راست و پشت دیوار',
      joinBtn: 'ورود به فضا',
      joining: 'در حال اتصال...',
      onlineInRoom: (n) => `${toFaDigits(n)} نفر الان در این فضا هستند`,
      newRoomHint: 'فضای تازه — با لینک دعوت بقیه رو بیار',
      headphoneTip: 'برای حس دقیق چپ و راست، هدفون پیشنهاد می‌شه',
      featureSpatial: 'صدای HRTF ۳۶۰°',
      featureWalls: 'خفگی صدا پشت دیوار',
      featureFree: 'اتاق‌های خصوصی + P2P',
      previewNoCam: 'دوربین خاموش است',
      permissionHint: 'می‌تونی بدون میکروفون هم وارد بشی و فقط بشنوی.',
    },
    maps: {
      classroom: {
        name: 'کلاس مدرسه (۵×۳ متر)',
        desc: 'کلاس ۵ متر در ۳ متر شما: ۲ پنجره شمال، میزهای چپ، سکوی پله‌ای معلم، تخته راست و راهرو',
      },
      studio: {
        name: 'استودیوی مدرن',
        desc: 'میزهای کار باز، ۲ اتاق جلسه، غرفه تماس، کافه و صحنه ارائه',
      },
      garden: {
        name: 'باغ و کافه حیاط',
        desc: 'آلاچیق‌های خصوصی، حوض آب، مسیر سنگی، کافه و آتشگاه',
      },
      blank: {
        name: 'زمین خالی (بساز!)',
        desc: 'فضای باز آماده برای ساخت کامل محیط سه‌بعدی دلخواه خودت',
      },
    },
    topbar: {
      copyInvite: 'کپی لینک دعوت',
      copied: 'کپی شد!',
      peopleCount: (n) => `${toFaDigits(n)} نفر`,
      openFloor: 'فضای باز',
      privateBadge: 'خصوصی',
      stageBadge: 'پخش برای همه',
      reconnecting: 'در حال اتصال مجدد...',
      connected: 'متصل',
      offline: 'آفلاین',
      demoActive: 'تست صدا فعال',
    },
    dock: {
      micOn: 'میکروفون (M)',
      micOff: 'وصل میکروفون (M)',
      camOn: 'دوربین (V)',
      camOff: 'روشن کردن دوربین (V)',
      shareScreen: 'اشتراک صفحه',
      stopShare: 'توقف اشتراک',
      react: 'واکنش (۱ تا ۶)',
      raiseHand: 'بلند کردن دست (H)',
      lowerHand: 'پایین آوردن دست (H)',
      demoAudio: 'تست صدای سه‌بعدی',
      chat: 'گفتگو (T)',
      people: 'افراد',
      settings: 'تنظیمات',
      leave: 'خروج',
      sitHint: 'E برای نشستن',
      standHint: 'حرکت برای بلند شدن',
      pttActive: 'میکروفون موقت روشن (Y)',
      controlsHint: 'WASD / جهت‌نما یا کلیک روی نقشه برای حرکت',
    },
    panel: {
      peopleTab: 'افراد',
      chatTab: 'چت',
      you: 'شما',
      demoTag: 'تست صدا',
      walkTo: 'رفتن پیش او',
      wave: 'دست تکان دادن',
      audible: 'شنیده می‌شه',
      muffled: 'پشت دیوار',
      silent: 'خارج از برد',
      sameRoom: 'هم‌اتاق',
      broadcast: 'روی صحنه',
      volume: 'بلندی صدا',
      metersAway: (m) => (m < 0.4 ? 'کنار شما' : `${toFaDigits(m)} متر`),
      statusAvailable: 'در دسترس',
      statusBusy: 'مشغول',
      statusAway: 'دور از میز',
      noOthersTitle: 'هنوز کس دیگری وارد نشده',
      noOthersDesc: 'لینک دعوت را بفرست یا تب دوم باز کن تا مکالمه واقعی را امتحان کنی.',
      enableDemoCta: 'روشن کردن صدای آزمایشی',
      scopeNearby: 'نزدیک‌ها',
      scopeZone: 'همین اتاق',
      scopeAll: 'همه',
      chatPlaceholderNearby: 'پیام به افراد نزدیک شما...',
      chatPlaceholderZone: 'پیام داخل همین اتاق...',
      chatPlaceholderAll: 'پیام به کل فضا...',
      noMessages: 'هنوز پیامی ارسال نشده است.',
      send: 'ارسال',
      emptyZoneTag: 'فضای باز',
      nearbyOnlyTip: 'فقط کسانی که نزدیکت هستند می‌بینند',
      zoneOnlyTip: 'فقط اعضای همین اتاق خصوصی می‌بینند',
      everyoneTip: 'همه افراد داخل نقشه می‌بینند',
    },
    settings: {
      title: 'تنظیمات صدا و فضا',
      audioSection: 'موتور صدای سه‌بعدی (Web Audio)',
      micDevice: 'میکروفون ورودی',
      speakerVolume: 'صدای کل خروجی',
      hearingRadius: 'شعاع شنوایی در فضای باز',
      headTracking: 'چرخش گوش با جهت نگاه',
      headTrackingDesc: 'خاموش: چپ نقشه همیشه گوش چپ (طبیعی‌تر برای نقشه ۲بعدی)',
      wallOcclusion: 'شبیه‌سازی خفگی صدا پشت دیوار',
      wallOcclusionDesc: 'اعمال فیلتر پایین‌گذر وقتی دیوار یا شیشه بین شماست',
      visualSection: 'نمایش روی نقشه',
      showHearingRing: 'نمایش حلقه شعاع شنوایی',
      showAcousticRays: 'نمایش خطوط موج صدا',
      showAcousticRaysDesc: 'مسیر صوتی به هر گوینده (نقطه‌چین هنگام عبور از دیوار)',
      showMiniMap: 'نمایش نقشه کوچک (Mini-map)',
      spaceSection: 'تغییر نقشه فضا',
      switchMap: 'محیط فعال',
      switchMapDesc: 'برای همه افراد داخل این اتاق تغییر می‌کند',
      shortcutsTitle: 'میانبرهای کیبورد (حتی با کیبورد فارسی)',
      shortcutMove: 'حرکت در نقشه',
      shortcutClick: 'کلیک روی زمین: راه رفتن خودکار از درها',
      shortcutMic: 'قطع / وصل میکروفون',
      shortcutPtt: 'نگه داشتن Y (یا Shift+Space): صحبت موقت',
      shortcutCam: 'روشن / خاموش دوربین',
      shortcutHand: 'بلند کردن دست',
      shortcutSit: 'نشستن روی صندلی نزدیک',
      shortcutJump: 'Space: پرش (در ماشین: ترمز دستی)',
      shortcutReact: 'واکنش سریع ایموجی',
      networkTitle: 'وضعیت شبکه WebRTC',
      stunOnly: 'حالت رایگان STUN (P2P مستقیم — بدون TURN اختصاصی)',
      turnReady: 'STUN + TURN فعال (سازگار با اینترنت‌های محدود)',
      close: 'بستن',
      defaultDevice: 'پیش‌فرض سیستم',
    },
    video: {
      sharingScreen: (name) => `صفحه نمایش ${name}`,
      expand: 'بزرگ‌نمایی',
      minimize: 'کوچک کردن',
      nearbyVideos: 'ویدیوی افراد نزدیک',
    },
    toasts: {
      copiedLink: 'لینک دعوت کپی شد — برای دوستانت بفرست!',
      wavedAtYou: (name) => `${name} برات دست تکون داد 👋`,
      walkToPerson: 'برو پیشش',
      waveSent: (name) => `برای ${name} دست تکون دادی 👋`,
      enteredPrivate: (zone) => `وارد فضای خصوصی «${zone}» شدی — صدا فقط داخل اینجاست`,
      enteredStage: (zone) => `روی «${zone}» هستی — صدات به کل فضا می‌رسه`,
      leftZone: 'وارد فضای باز شدی',
      mapChanged: (name, map) => `${name} نقشه را به «${map}» تغییر داد`,
      mapUpdated: (name) => `${name} چیدمان محیط سه‌بعدی را ویرایش کرد`,
      worldSaved: (name) => `محیط «${name}» روی مرورگر ذخیره شد`,
      worldLoaded: (name) => `محیط «${name}» بارگذاری و همگام شد`,
      worldImported: 'فایل محیط با موفقیت وارد شد و برای همه اعمال گردید',
      worldImportFailed: 'فایل نقشه معتبر نبود (فایل .openfloor.json یا .json انتخاب کن)',
      worldExported: (fileName) => `نقشه با موفقیت دانلود شد: ${fileName}`,
      worldImportedNamed: (title, walls, furniture) =>
        `نقشه «${title}» بارگذاری شد (${toFaDigits(walls)} دیوار · ${toFaDigits(furniture)} وسیله)`,
      webglFallback: 'حالت ۲بعدی فعال شد (WebGL در دسترس نیست)',
      micDenied: 'دسترسی میکروفون داده نشد — به صورت شنونده ادامه می‌دهی',
      camDenied: 'دسترسی دوربین داده نشد',
      screenDenied: 'اشتراک‌گذاری صفحه لغو شد یا در دسترس نیست',
      demoEnabled: 'منابع صدای تستی روشن شد — با هدفون دور دیوارها و اتاق‌ها بچرخ!',
      demoDisabled: 'منابع صدای تستی خاموش شد',
      audioResumed: 'موتور صدای سه‌بعدی فعال شد',
      roomFull: 'ظرفیت این اتاق تکمیل شده است',
    },
    telemetry: {
      left: 'چپ',
      right: 'راست',
      center: 'روبه‌رو',
      behindWall: 'پشت دیوار',
      demoBanner: 'حالت تست صدا فعال است: دور دیوار وسط بچرخ یا وارد اتاق جلسه سرو شو!',
      demoStop: 'خاموش کردن تست',
      recenter: 'تمرکز روی من',
      zoomIn: 'بزرگ‌نمایی',
      zoomOut: 'کوچک‌نمایی',
      camOrbit: 'نمای سه‌بعدی آزاد (C)',
      camFirstPerson: 'نمای اول‌شخص (C)',
      view2D: 'نقشه ۲بعدی',
      view3D: 'دنیای ۳بعدی',
      rotateCamHint: 'کلیک راست / Q·E چرخش دوربین · C اول‌شخص · B ساخت محیط',
      fpCamHint: 'WASD حرکت · کشیدن یا دابل‌کلیک موس / ←→ چرخش · C نمای آزاد · B ساخت',
      fpPointerLocked: 'نگاه آزاد فعال است · ESC برای آزاد کردن موس',
    },
    builder: {
      toggleBtn: 'ساخت محیط',
      doneBtn: 'پایان ساخت',
      title: 'طراح دنیای سه‌بعدی',
      subtitle: 'تغییرات فوراً روی صدا، دیوارها و همه افراد اتاق اعمال می‌شه',
      toolSelect: 'انتخاب',
      toolRoom: 'اتاق کامل',
      toolWall: 'دیوار',
      toolPlaster: 'گچ و آجر',
      plasterModeApply: 'گچ زدن',
      plasterModeScrape: 'تراشیدن گچ',
      plasterBandLabel: 'محدوده ارتفاع گچ',
      plasterBandFull: 'کل ارتفاع',
      plasterBandLower: 'نیمه پایین',
      plasterBandUpper: 'نیمه بالا',
      plasterBandCustom: 'آزاد (مستطیل)',
      plasterColorLabel: 'رنگ ملات / گچ',
      plasterSideFront: 'سمت جلو',
      plasterSideBack: 'سمت پشت',
      plasterFillFullHint: 'روی یک سمت دیوار کلیک و درگ کن تا فقط همان ناحیه گچ‌کاری شود (کلیک کوتاه = کل این سمت)',
      plasterClearWall: 'حذف همه گچ‌ها',
      plasterPatchCount: (n: number) => `${n} ناحیه گچ`,
      plasterAppliedToast: 'لایه گچ روی دیوار کشیده شد',
      plasterScrapedToast: 'لایه گچ از ناحیه انتخابی تراشیده شد',
      hintPlaster: 'روی سمت دلخواه دیوار (آجری/ساده/نیم‌دیوار) بکش تا از نقطه شروع تا پایان گچ بخورد',
      toolFurniture: 'وسایل',
      toolSeat: 'صندلی',
      toolZone: 'ناحیه صدا',
      toolFloor: 'کف‌پوش',
      toolErase: 'حذف',
      catArch: 'در و پله',
      catSchool: 'مدرسه',
      catTables: 'میز',
      catSeating: 'نشیمن',
      catPantry: 'آبدارخانه',
      catNature: 'طبیعت',
      catDecor: 'دکور',
      autoSeatsLabel: 'ساخت خودکار صندلی کنار نیمکت/میز',
      framedWindowLabel: 'ساخت پنجره قاب‌دار مدرسه (با طاقچه و پرده)',
      doorAutoCutTip: 'روی هر دیواری کلیک کنی خودش دیوار رو می‌بره و درِ قابل‌عبور می‌ذاره! (کلید R برای چرخش)',
      windowAutoCutTip: 'روی دیوار کلیک کن تا پنجره قاب‌دار باز بشه، یا در فضای آزاد بذار!',
      stairsWalkTip: 'پله‌های سنگی شیب‌دار (~۳۵°) پشت‌سرهم متصل می‌شن! بعد از ۲ یا ۳ پله، «پاگرد پیچش» رو بزن تا سر پله قفل بشه (چپ/راست/وسط)، بعد دوباره «پله شیب‌دار» رو بردار و از کنار پله قبلی (برگشت ۱۸۰° U-شکل یا ۹۰° L-شکل) ادامه بده به بالا. پاگرد از ۴ گوشه قابل تغییر سایزه!',
      tallStairsTip: 'راه‌پله کامل از طبقه ۱ تا طبقه ۲ (+۳ متر)! بعد از گذاشتنش، بالا روی «طبقه ۲» بزن و کف و اتاق‌های طبقه بالا رو بساز.',
      roofCanopyTip: 'سقف‌ها هنگام ساخت نیمه‌شفاف می‌شن تا داخل اتاق رو راحت ببینی؛ وقتی «پایان ساخت» رو بزنی کاملاً واقعی و بسته می‌شن!',
      floor1Btn: 'طبقه ۱ (همکف)',
      floor2Btn: 'طبقه ۲ (+۳m)',
      toggleUpperShow: 'نمایش ط۲',
      toggleUpperHide: 'مخفی ط۲',
      wallColorLabel: 'رنگ دیوار',
      wallColorAuto: 'خودکار',
      wallHeightLabel: 'ارتفاع دیوار (متر)',
      downloadMapBtn: 'دانلود مپ',
      loadMapFileBtn: 'باز کردن مپ',
      mapTitlePlaceholder: 'نام نقشه برای دانلود...',
      lobbyImportFileBtn: 'باز کردن مپ دانلود شده (.json)',
      scratchImportFileBtn: 'یا فایل مپ قبلی رو باز کن (.openfloor.json)',
      onFloor2Badge: 'طبقه ۲ · +۳m',
      wallAngleSnapLabel: 'صاف کردن زاویه دیوار (۴۵° / ۹۰°)',
      wallChainLabel: 'ادامه خودکار دیوار (اتصال پشت‌سرهم)',
      eraseFilterLabel: 'فقط این نوع رو حذف کن:',
      eraseAll: 'همه',
      snapFree: 'آزاد',
      camTopDown: 'نمای بالا (T)',
      camIso: 'نمای سه‌بعدی',
      camCenter: 'وسط مپ',
      openWorldBadge: '∞ زمین باز بدون محدودیت',
      windowCutToast: 'پنجره قاب‌دار در دیوار نصب شد',
      roomDoorSide: 'جهت درِ ورودی اتاق',
      doorSouth: 'پایین',
      doorNorth: 'بالا',
      doorEast: 'راست',
      doorWest: 'چپ',
      doorNone: 'بدون در',
      roomWithDoorFrame: 'قاب درِ باز سه‌بعدی بگذار',
      roomWithWindows: 'پنجره‌های قاب‌دار روبه‌روی در بگذار',
      roomWithPrivateZone: 'عایق صدای خصوصی برای داخل کلاس',
      roomAutoMerge: 'باز کردن خودکار دیوار بین اتاق‌ها',
      roomFloorLabel: 'کف‌پوش داخل اتاق',
      roomFullLabel: 'اتاق کامل',
      roomCornerBadge: 'هر گوشه نارنجی اتاق را روی نقشه بکش تا سایزش عوض بشه',
      roomCornerHover: 'بکشید برای تغییر سایز اتاق',
      wallWillOpen: 'دیوار بین اتاق‌ها باز می‌شود',
      wallOpenedToast: (count) =>
        count > 1 ? `دیوار بین اتاق‌ها باز شد (${count} بخش)` : 'دیوار بین اتاق‌ها باز شد',
      duplicateBtn: 'کپی',
      resizeWidth: 'عرض',
      resizeDepth: 'عمق',
      newScratchBtn: 'ساخت از صفر',
      clearAllZero: 'پاک کردن کامل (صفر مطلق)',
      scratchModalTitle: 'ساخت مپ و مدرسه از صفر',
      scratchModalSubtitle: 'زمین باز بدون محدودیت بساز و هر جا دوست داری دیوار، در، پنجره و پله بگذار',
      scratchNameLabel: 'نام مدرسه یا مپ',
      scratchNamePlaceholder: 'مثلاً مدرسه من، کلاس ریاضی...',
      scratchLayoutLabel: 'حالت شروع',
      scratchLayoutEmpty: 'زمین کاملاً خالی (صفر مطلق)',
      scratchLayoutEmptyDesc: 'بدون هیچ دیوار و وسیله‌ای — آزادی ۱۰۰٪ برای طراحی کل مدرسه و حیاط',
      scratchLayoutLot: 'محوطه مدرسه با دیوار دور حیاط',
      scratchLayoutLotDesc: 'دیوار دور زمین با دروازه ورودی؛ داخل کاملاً خالی و آماده ساخت کلاس‌ها',
      scratchLayoutShell: 'یک کلاس خالی (بدون وسیله)',
      scratchLayoutShellDesc: 'یک چهاردیواری خالی با ۲ پنجره و درِ باز؛ آماده چیدمان و افزودن کلاس‌های بعدی',
      scratchGroundLabel: 'جنس زمین پایه',
      scratchGroundGrass: 'چمن حیاط مدرسه',
      scratchGroundTerrazzo: 'موزاییک کلاس',
      scratchGroundStone: 'سنگ حیاط / راهرو',
      scratchGroundOak: 'پارکت بلوط',
      scratchIncludeBot: 'افزودن ۱ ربات تست صدا (برای آزمایش دیوارها)',
      scratchCancel: 'انصراف',
      scratchCreateBtn: 'شروع ساخت مپ جدید',
      lobbyScratchBtn: 'ساخت مدرسه / مپ از صفر',
      lobbySavedHint: 'یا یکی از مپ‌های ذخیره‌شده‌ات رو باز کن:',
      boardGreen: 'تخته سبز',
      boardWhite: 'وایت‌برد',
      boardSmart: 'تخته هوشمند',
      wallMaterial: 'جنس دیوار (اثر روی صدا)',
      colorLabel: 'رنگ',
      rotate: 'چرخش ۴۵° (R)',
      gridSnap: 'تراز شبکه‌ای',
      undo: 'برگشت',
      redo: 'جلو',
      deleteSelected: 'حذف مورد انتخابی',
      zoneKindPrivate: 'اتاق خصوصی (عایق صدا)',
      zoneKindStage: 'صحنه ارائه (پخش برای همه)',
      zoneNameLabel: 'نام ناحیه',
      zoneNamePlaceholder: 'مثلاً اتاق فکر، کافه...',
      lightingLabel: 'نور و حال‌وهوای آسمان',
      lightDay: 'روز آفتابی',
      lightSunset: 'غروب گرم',
      lightNight: 'شب دنج',
      seatOffice: 'صندلی اداری',
      seatStool: 'چهارپایه بار',
      seatWood: 'صندلی چوبی',
      worldSection: 'ذخیره، الگو و خروجی',
      worldNamePlaceholder: 'نام محیط سفارشی...',
      saveLocal: 'ذخیره',
      savedWorlds: 'محیط‌های ذخیره‌شده من',
      noSavedWorlds: 'هنوز محیطی ذخیره نکردی',
      loadBtn: 'باز کردن',
      exportJson: 'خروجی JSON',
      importJson: 'ورود JSON',
      starterTemplate: 'قالب آماده شروع',
      resetTemplate: 'بازنشانی',
      clearRoom: 'خالی کردن داخل فضا',
      hintSelect: 'روی وسیله کلیک و درگ کن · گوشه‌های نارنجی اتاق رو بکش تا سایز کل اتاق عوض بشه · R چرخش · Delete حذف',
      hintRoom: 'مستطیل بکش تا اتاق کامل ساخته بشه · روی دیوار بکشی دیوار بینشون باز میشه · گوشه‌های اتاق رو بکش برای تغییر سایز!',
      hintWall: 'روی زمین کلیک کن و بکش تا دیوار یا پنجره قاب‌دار سه‌بعدی کشیده بشه',
      hintFurniture: 'کلیک کن تا وسیله قرار بگیره · R چرخش · قرار دادن در روی دیوار خودش دیوار رو باز می‌کنه',
      hintSeat: 'روی زمین کلیک کن تا صندلی قابل نشستن اضافه بشه · R برای جهت',
      hintZone: 'روی زمین بکش تا اتاق خصوصی عایق صدا یا صحنه بسازی',
      hintFloor: 'روی زمین بکش تا کف‌پوش (موزاییک، چمن، سکوی تخته، پارکت) پهن کنی',
      hintErase: 'روی هر جسم سه‌بعدی کلیک کن یا دستت رو نگه دار و بکش تا پشت‌سرهم حذف بشن (Ctrl+Z برگشت)',
      liveSyncNote: 'همگام‌سازی زنده برای همه اعضای اتاق',
    },
  },
  en: {
    dir: 'ltr',
    brand: 'OpenFloor',
    tagline: '3D spatial audio meetings with a live custom world builder',
    lobby: {
      badge: '100% Free · 3D World + Builder · Direct P2P WebRTC',
      heroTitle: 'Walk the room. Hear people where they stand.',
      heroSubtitle:
        'Voices pan naturally in 3D space, fade with distance, muffle through walls, and stay completely private inside meeting rooms.',
      nameLabel: 'Your name',
      namePlaceholder: 'e.g. Sara, Arash, Alex...',
      roomLabel: 'Room code',
      roomPlaceholder: 'main-studio',
      randomRoom: 'New room',
      mapLabel: 'Floorplan',
      avatarLabel: 'Avatar color & badge',
      micReady: 'Mic on',
      micOff: 'Mic muted',
      camReady: 'Camera on',
      camOff: 'Camera off',
      demoToggleTitle: 'Spatial audio test sources (try solo with headphones)',
      demoToggleDesc: 'Café vinyl, courtyard fountain, and two bots to test panning & walls',
      joinBtn: 'Enter space',
      joining: 'Connecting...',
      onlineInRoom: (n) => `${n} ${n === 1 ? 'person' : 'people'} here right now`,
      newRoomHint: 'Fresh room — share the invite link once inside',
      headphoneTip: 'Wear headphones for crisp left/right HRTF audio',
      featureSpatial: '360° HRTF Audio',
      featureWalls: 'Wall Occlusion',
      featureFree: 'Private Rooms + P2P',
      previewNoCam: 'Camera is off',
      permissionHint: 'You can join as a listener without a microphone too.',
    },
    maps: {
      classroom: {
        name: 'School Classroom (5×3m)',
        desc: 'Exact 5m × 3m classroom: 2 north windows, west desks, raised teacher step & east board',
      },
      studio: {
        name: 'Modern Studio',
        desc: 'Open desks, 2 boardrooms, phone booths, espresso bar & stage',
      },
      garden: {
        name: 'Garden Courtyard',
        desc: 'Private gazebos, stone paths, fountain pond, café & firepit',
      },
      blank: {
        name: 'Blank Canvas (Build!)',
        desc: 'Open architectural sandbox ready for your custom 3D space',
      },
    },
    topbar: {
      copyInvite: 'Copy invite',
      copied: 'Copied!',
      peopleCount: (n) => `${n} online`,
      openFloor: 'Open Floor',
      privateBadge: 'Private',
      stageBadge: 'Broadcasting',
      reconnecting: 'Reconnecting...',
      connected: 'Connected',
      offline: 'Offline',
      demoActive: 'Audio Demo On',
    },
    dock: {
      micOn: 'Mute (M)',
      micOff: 'Unmute (M)',
      camOn: 'Camera off (V)',
      camOff: 'Camera on (V)',
      shareScreen: 'Share screen',
      stopShare: 'Stop sharing',
      react: 'React (1–6)',
      raiseHand: 'Raise hand (H)',
      lowerHand: 'Lower hand (H)',
      demoAudio: 'Spatial audio demo',
      chat: 'Chat (T)',
      people: 'People',
      settings: 'Settings',
      leave: 'Leave',
      sitHint: 'Press E to sit',
      standHint: 'Move to stand up',
      pttActive: 'Push-to-talk active (Y)',
      controlsHint: 'WASD / Arrows or click the floor to walk',
    },
    panel: {
      peopleTab: 'People',
      chatTab: 'Chat',
      you: 'You',
      demoTag: 'Demo',
      walkTo: 'Walk over',
      wave: 'Wave',
      audible: 'Audible',
      muffled: 'Through wall',
      silent: 'Out of range',
      sameRoom: 'Same room',
      broadcast: 'On stage',
      volume: 'Volume',
      metersAway: (m) => (m < 0.4 ? 'Right next to you' : `${m}m away`),
      statusAvailable: 'Available',
      statusBusy: 'Focused',
      statusAway: 'Away',
      noOthersTitle: 'You are the first one here',
      noOthersDesc: 'Share the invite link or open a second browser tab to test live talk.',
      enableDemoCta: 'Start spatial audio demo',
      scopeNearby: 'Nearby',
      scopeZone: 'This room',
      scopeAll: 'Everyone',
      chatPlaceholderNearby: 'Message people nearby...',
      chatPlaceholderZone: 'Message this private room...',
      chatPlaceholderAll: 'Message the whole floor...',
      noMessages: 'No messages yet.',
      send: 'Send',
      emptyZoneTag: 'Open floor',
      nearbyOnlyTip: 'Visible only to people standing near you',
      zoneOnlyTip: 'Visible only inside this private room',
      everyoneTip: 'Visible to everyone in the room',
    },
    settings: {
      title: 'Audio & Space Settings',
      audioSection: 'Spatial Audio Engine (Web Audio)',
      micDevice: 'Microphone input',
      speakerVolume: 'Master volume',
      hearingRadius: 'Open-floor hearing radius',
      headTracking: 'Rotate ears with facing direction',
      headTrackingDesc: 'Off: map-left is always left ear (best for top-down view)',
      wallOcclusion: 'Wall acoustic occlusion',
      wallOcclusionDesc: 'Muffles voices with a low-pass filter behind walls & glass',
      visualSection: 'Map overlays',
      showHearingRing: 'Show hearing radius ring',
      showAcousticRays: 'Show acoustic tether rays',
      showAcousticRaysDesc: 'Draws live sound lines (dashed when passing through a wall)',
      showMiniMap: 'Show mini-map',
      spaceSection: 'Floorplan map',
      switchMap: 'Active map',
      switchMapDesc: 'Updates the layout for everyone in this room',
      shortcutsTitle: 'Keyboard shortcuts',
      shortcutMove: 'Walk around',
      shortcutClick: 'Click floor: auto-walk through doors',
      shortcutMic: 'Toggle microphone',
      shortcutPtt: 'Hold Y (or Shift+Space): push-to-talk',
      shortcutCam: 'Toggle camera',
      shortcutHand: 'Raise / lower hand',
      shortcutSit: 'Sit in nearest chair',
      shortcutJump: 'Space: jump (handbrake while driving)',
      shortcutReact: 'Quick emoji reactions',
      networkTitle: 'WebRTC networking',
      stunOnly: 'Free STUN mode (direct P2P — no custom TURN configured)',
      turnReady: 'STUN + TURN enabled (works across strict networks)',
      close: 'Done',
      defaultDevice: 'System default',
    },
    video: {
      sharingScreen: (name) => `${name}'s screen`,
      expand: 'Expand',
      minimize: 'Minimize',
      nearbyVideos: 'Nearby cameras',
    },
    toasts: {
      copiedLink: 'Invite link copied — send it to your team!',
      wavedAtYou: (name) => `${name} waved at you 👋`,
      walkToPerson: 'Walk over',
      waveSent: (name) => `Waved at ${name} 👋`,
      enteredPrivate: (zone) => `Entered private room “${zone}” — audio is isolated here`,
      enteredStage: (zone) => `On “${zone}” — everyone on the floor can hear you`,
      leftZone: 'Back on the open floor',
      mapChanged: (name, map) => `${name} switched the map to “${map}”`,
      mapUpdated: (name) => `${name} edited the 3D environment`,
      worldSaved: (name) => `Saved “${name}” to this browser`,
      worldLoaded: (name) => `Loaded & synced “${name}”`,
      worldImported: 'Imported world file and synced with the room',
      worldImportFailed: 'Invalid map file (choose a .openfloor.json or .json file)',
      worldExported: (fileName) => `Map downloaded: ${fileName}`,
      worldImportedNamed: (title, walls, furniture) =>
        `Loaded “${title}” (${walls} walls · ${furniture} items)`,
      webglFallback: 'Using 2D view (WebGL unavailable)',
      micDenied: 'Microphone permission denied — joining as listener',
      camDenied: 'Camera permission denied',
      screenDenied: 'Screen sharing cancelled or unavailable',
      demoEnabled: 'Audio demo active — walk behind walls & into rooms with headphones!',
      demoDisabled: 'Audio demo turned off',
      audioResumed: 'Spatial audio engine resumed',
      roomFull: 'This room is full',
    },
    telemetry: {
      left: 'L',
      right: 'R',
      center: 'C',
      behindWall: 'Muffled',
      demoBanner: 'Audio Demo On: walk behind the central partition wall or step inside Cypress Room!',
      demoStop: 'Stop demo',
      recenter: 'Center on me',
      zoomIn: 'Zoom in',
      zoomOut: 'Zoom out',
      camOrbit: '3D Orbit view (C)',
      camFirstPerson: 'First-person walk (C)',
      view2D: '2D Plan',
      view3D: '3D World',
      rotateCamHint: 'Right-drag / Q·E orbit · C 1st-person · B build world',
      fpCamHint: 'WASD walk · Drag, double-click or ←→ to look · C orbit · B build',
      fpPointerLocked: 'Free look active · Press ESC to unlock cursor',
    },
    builder: {
      toggleBtn: 'Build',
      doneBtn: 'Done',
      title: '3D World Builder',
      subtitle: 'Edits update acoustics, walls & everyone in the room live',
      toolSelect: 'Select',
      toolRoom: 'Room',
      toolWall: 'Wall',
      toolPlaster: 'Plaster / Brick',
      plasterModeApply: 'Apply Plaster',
      plasterModeScrape: 'Scrape Off',
      plasterBandLabel: 'Vertical coverage',
      plasterBandFull: 'Full height',
      plasterBandLower: 'Lower half',
      plasterBandUpper: 'Upper half',
      plasterBandCustom: 'Free box',
      plasterColorLabel: 'Plaster tint',
      plasterSideFront: 'Front face',
      plasterSideBack: 'Back face',
      plasterFillFullHint: 'Click & drag on one wall face to plaster just that region (quick click = full face)',
      plasterClearWall: 'Clear plaster',
      plasterPatchCount: (n: number) => `${n} plaster coat${n === 1 ? '' : 's'}`,
      plasterAppliedToast: 'Plaster coat applied to wall face',
      plasterScrapedToast: 'Plaster scraped from selected area',
      hintPlaster: 'Drag along one face of a brick, solid, or half wall to plaster from point A to point B',
      toolFurniture: 'Objects',
      toolSeat: 'Seat',
      toolZone: 'Zone',
      toolFloor: 'Floor',
      toolErase: 'Erase',
      catArch: 'Doors & Stairs',
      catSchool: 'School',
      catTables: 'Tables',
      catSeating: 'Seats',
      catPantry: 'Pantry',
      catNature: 'Nature',
      catDecor: 'Decor',
      autoSeatsLabel: 'Auto-add paired chairs with desks',
      framedWindowLabel: 'Framed school window (sill & blind)',
      doorAutoCutTip: 'Hover any wall to align & click to auto-cut a walkable opening! (Press R to rotate)',
      windowAutoCutTip: 'Click any wall to cut in a framed glass window, or place standalone anywhere!',
      stairsWalkTip: 'Steep chainable stairs (~35°) snap back-to-back! After 2–3 flights, switch to "Turn Landing (L/U)" to snap flush (left/right/center), then switch back to stairs and continue upward right beside the incoming run (180° U-turn or 90° L-turn). Resize landings from all 4 corners!',
      tallStairsTip: 'Full staircase from Floor 1 to Floor 2 (+3.0m)! Switch to "Floor 2" above to lay upper-floor slabs & classrooms.',
      roofCanopyTip: 'Roofs turn translucent in Build Mode so you can furnish inside — click Done to see them solid with LEDs & skylight!',
      floor1Btn: 'Floor 1 (0m)',
      floor2Btn: 'Floor 2 (+3m)',
      toggleUpperShow: 'Show F2',
      toggleUpperHide: 'Hide F2',
      wallColorLabel: 'Wall color',
      wallColorAuto: 'Auto',
      wallHeightLabel: 'Wall height (m)',
      downloadMapBtn: 'Download map',
      loadMapFileBtn: 'Open map file',
      mapTitlePlaceholder: 'Map name for download...',
      lobbyImportFileBtn: 'Open downloaded map (.json)',
      scratchImportFileBtn: 'Or open a saved map file (.openfloor.json)',
      onFloor2Badge: 'Floor 2 · +3m',
      wallAngleSnapLabel: 'Ortho / 45° angle lock',
      wallChainLabel: 'Chain continuous walls',
      eraseFilterLabel: 'Erase layer filter:',
      eraseAll: 'All',
      snapFree: 'Free',
      camTopDown: 'Top-Down (T)',
      camIso: '3D View',
      camCenter: 'Recenter',
      openWorldBadge: '∞ Limitless Open World',
      windowCutToast: 'Framed window cut into wall',
      roomDoorSide: 'Doorway side',
      doorSouth: 'South',
      doorNorth: 'North',
      doorEast: 'East',
      doorWest: 'West',
      doorNone: 'None',
      roomWithDoorFrame: 'Add 3D open doorway frame',
      roomWithWindows: 'Add framed windows opposite door',
      roomWithPrivateZone: 'Make room soundproof private zone',
      roomAutoMerge: 'Auto-open shared walls between rooms',
      roomFloorLabel: 'Interior floor material',
      roomFullLabel: 'Full Room',
      roomCornerBadge: 'Drag any orange corner handle on the map to resize the room',
      roomCornerHover: 'Drag corner to resize room',
      wallWillOpen: 'Wall between rooms will open',
      wallOpenedToast: (count) =>
        count > 1 ? `Opened wall between rooms (${count} segments)` : 'Opened wall between rooms',
      duplicateBtn: 'Copy',
      resizeWidth: 'Width',
      resizeDepth: 'Depth',
      newScratchBtn: 'From Scratch',
      clearAllZero: 'Wipe everything (100% empty)',
      scratchModalTitle: 'Build Map / School from Scratch',
      scratchModalSubtitle: 'Start on a limitless open ground & place walls, doors, windows, and stairs anywhere',
      scratchNameLabel: 'School or map name',
      scratchNamePlaceholder: 'e.g. My School, Math Wing...',
      scratchLayoutLabel: 'Starting canvas',
      scratchLayoutEmpty: 'Completely Empty Lot (Zero)',
      scratchLayoutEmptyDesc: '0 walls, 0 furniture — total freedom to draw your whole school & yard',
      scratchLayoutLot: 'Fenced School Yard',
      scratchLayoutLotDesc: 'Outer perimeter wall with entrance gate; open empty land inside',
      scratchLayoutShell: 'Empty Classroom Shell',
      scratchLayoutShellDesc: 'One unfurnished room with 2 windows & open door ready to expand',
      scratchGroundLabel: 'Base ground surface',
      scratchGroundGrass: 'School Lawn',
      scratchGroundTerrazzo: 'School Terrazzo',
      scratchGroundStone: 'Courtyard Stone',
      scratchGroundOak: 'Oak Wood',
      scratchIncludeBot: 'Include 1 audio test bot (to test wall occlusion)',
      scratchCancel: 'Cancel',
      scratchCreateBtn: 'Start Building',
      lobbyScratchBtn: 'Build School / Map from Scratch',
      lobbySavedHint: 'Or reopen a saved custom map:',
      boardGreen: 'Green Chalk',
      boardWhite: 'Whiteboard',
      boardSmart: 'Smart Black',
      wallMaterial: 'Wall material (affects sound)',
      colorLabel: 'Color',
      rotate: 'Rotate 45° (R)',
      gridSnap: 'Grid snap',
      undo: 'Undo',
      redo: 'Redo',
      deleteSelected: 'Delete selected',
      zoneKindPrivate: 'Private Room (soundproof)',
      zoneKindStage: 'Stage (broadcast to all)',
      zoneNameLabel: 'Zone label',
      zoneNamePlaceholder: 'e.g. Think Tank, Café...',
      lightingLabel: 'Sky & Lighting mood',
      lightDay: 'Sunny Day',
      lightSunset: 'Golden Sunset',
      lightNight: 'Cozy Night',
      seatOffice: 'Office Chair',
      seatStool: 'Bar Stool',
      seatWood: 'Wood Chair',
      worldSection: 'Save, Templates & JSON',
      worldNamePlaceholder: 'Custom world name...',
      saveLocal: 'Save',
      savedWorlds: 'My saved worlds',
      noSavedWorlds: 'No saved worlds yet',
      loadBtn: 'Load',
      exportJson: 'Export JSON',
      importJson: 'Import JSON',
      starterTemplate: 'Starter template',
      resetTemplate: 'Reset',
      clearRoom: 'Clear interior',
      hintSelect: 'Drag items to move · Drag orange room corner handles to resize · R rotate · Delete erase',
      hintRoom: 'Drag a rectangle for a full room · Draw onto any wall to open the wall between them · Drag corners to resize!',
      hintWall: 'Click & drag on the floor to draw a 3D wall or framed school window',
      hintFurniture: 'Click to place · R rotate · Placing a door on a wall auto-cuts the opening!',
      hintSeat: 'Click on the floor to add a usable seat · R to turn',
      hintZone: 'Drag a rectangle for a soundproof room or broadcast stage',
      hintFloor: 'Drag a rectangle to lay terrazzo, lawn, stage deck, or oak wood',
      hintErase: 'Click any 3D object directly — or hold & drag to erase smoothly (Ctrl+Z undoes whole stroke)',
      liveSyncNote: 'Synced live with everyone in the room',
    },
  },
};

const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function toFaDigits(value: number | string): string {
  return String(value).replace(/\d/g, (d) => FA_DIGITS[Number(d)] ?? d);
}
