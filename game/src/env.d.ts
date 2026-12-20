/** The app's version from package.json (vite.config.ts `define`), e.g. "0.3.2". */
declare const __APP_VERSION__: string;
/** 在線更新's channel baked into a test build (RICH4_UPDATE_CHANNEL=test; players' builds: ''). */
declare const __UPDATE_CHANNEL__: string;
/** The 修改器 entry asked for at build time (RICH4_MODIFIER=1); else the desktop app's --modifier decides at start. */
declare const __MODIFIER_ENTRY__: boolean;
