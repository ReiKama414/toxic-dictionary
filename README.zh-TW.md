# 嘴替 Retort

[English](./README.md) · **繁體中文**

> **不帶髒字的多語反擊庫**：搜尖銳回嘴、一鍵複製，收藏留在這個瀏覽器

<p align="center">
  <a href="https://github.com/ReiKama414/toxic-dictionary">Star</a>
  ·
  <a href="https://reikama414.github.io/toxic-dictionary/">Demo</a>
  ·
  <a href="https://reikama414.vercel.app/">個人網站</a>
  ·
  <a href="#快速開始">快速開始</a>
  ·
  <a href="#license--授權">授權</a>
</p>

---

## 為什麼做

想嗆得有力，又不想髒字害自己被 ban。這個站把大量語錄依語氣、標籤與譯文整理好，方便找到能用的一句並立刻複製

---

## 亮點

- **大量語錄** — 主語錄加變體，涵蓋生活、職場、遊戲等場合
- **多語** — 繁中為底，並有日／韓／英／泰／越／印尼／粵語等，覆蓋度隨語料成長
- **對得上場合的篩選** — 場合、語氣、強度、字數、標籤，以及全域句尾句號開關
- **本機收藏** — 收藏與複製習慣留在這個瀏覽器（IndexedDB）
- **可離線的外殼** — 正式版 service worker 會快取殼層與語料

標成 draft 或 legacy 的譯文尚未經母語者驗證，請當草稿用

---

## 技術棧

| 層級 | 選用 |
| --- | --- |
| 應用 | Vite · React 18 · TypeScript |
| 搜尋 | Web Worker · 自建索引 · 近似比對後援 |
| 儲存 | IndexedDB（`idb-keyval`）· `localStorage` 設定 |
| 語料 | `.td` 模組 · TSV 譯文 · OpenCC 產生簡中 |
| 部署 | 靜態 `dist/` · GitHub Pages |

沒有帳號、API 金鑰或伺服器資料庫。整站是靜態檔加上瀏覽器儲存

---

## 快速開始

Node.js 20+ 與 npm

```bash
npm ci
npm run corpus
npm run dev
```

開啟 [localhost:5173](http://localhost:5173/)

| 指令 | 用途 |
| --- | --- |
| `npm ci` | 依 lockfile 安裝 |
| `npm run corpus` | 從 `corpus/` 建出 `public/data` |
| `npm run dev` | Vite 開發伺服器，埠 5173 |
| `npm run build` | 語料 + TypeScript + 正式包到 `dist/` |
| `npm run preview` | 預覽正式建置 |
| `npm run qa` | 語料建置並輸出詳細 QA |
| `npm run test:e2e` | Playwright 檢查 |

GitHub Pages 專案站請用 `VITE_BASE=/toxic-dictionary/` 建置

---

## 操作

| 動作 | 行為 |
| --- | --- |
| 搜尋 | 打中文、日文、英文或標籤。`/` 聚焦搜尋框 |
| 篩選 | 場合、語氣、強度、字數、標籤、收藏 |
| 複製 | 點語錄或變體。`Enter` 複製目前焦點 |
| 句號 | 全域去掉／保留句尾 `。`／`.`（顯示與複製皆套用） |
| 詳情 | 開卡片看變體、語言、說明與相關句 |
| 排版 | 一般、緊湊、雙欄、格狀 |

桌面按 `?` 可看快捷鍵

---

## 專案結構

```
toxic-dictionary/
├── corpus/              # 語料模組、i18n TSV、設定、QA
├── public/data/         # 執行期 JSON（由 npm run corpus 產出）
├── scripts/             # 語料建置與遷移
├── src/                 # React、worker、樣式
├── LICENSE
├── README.md
└── README.zh-TW.md
```

| 路徑 | 角色 |
| --- | --- |
| `corpus/modules/` | 語錄模組（`.td`） |
| `corpus/i18n/` | 各語言 TSV |
| `scripts/build-corpus.mjs` | 驗證、衍生簡中、寫入 `public/data` |
| `src/search.worker.ts` | 離線搜尋索引 |
| `src/App.tsx` | 外殼、篩選、鍵盤 |

---

## 第三方程式

`package.json` 裡的依賴維持各自授權，本倉庫不重新授權它們。粉圓／Huninn 由 Google Fonts 載入，適用其 OFL 條款

---

## 連結

| | |
| --- | --- |
| 倉庫 | [toxic-dictionary](https://github.com/ReiKama414/toxic-dictionary) |
| 線上 Demo | [GitHub Pages](https://reikama414.github.io/toxic-dictionary/) |
| 作者 | [ReiKama414](https://github.com/ReiKama414) |
| 個人網站 | [作品集](https://reikama414.vercel.app/) |
| 授權全文 | [LICENSE](./LICENSE) |

---

## License / 授權

MIT License. Copyright (c) 2026 ReiKama414.

- [GitHub](https://github.com/ReiKama414/toxic-dictionary)
- [個人網站](https://reikama414.vercel.app/)
- [授權全文](./LICENSE)

---

<sub>嘴替 Retort · ReiKama414 · MIT</sub>
