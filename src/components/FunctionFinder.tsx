// 機能から探す（依頼書 5.2.2「機能一覧型」／1.2 課題1「どこに何の機能があるか分かりにくい」）
//   FunctionDirectory  … 全機能を分類ごとに並べた一覧（検索語で絞り込む）。ホームと減価償却の機能一覧で共用。
//   FinderPanel        … ホームの機能一覧：タイトル部に見出しと検索ボックス、その下に全機能の一覧。
//                        検索ボックスに入力するとその場で一覧を絞り込む（確認メモ #147／#148）。
//   左メニューの「機能から探す」画面は、ホームと同じ一覧のため廃止した。
//   一覧の形：分類ごとに、左に大きなアイコンと分類名、右にその分類の機能を文字のリンクで並べる。
//   分類のアイコンは既存システムの機能ごとの色の枠で囲み、分類名もその色にする。機能はすべて同じ形の枠つきボタンで 1 行に 1 つ並べる。分類の間は仕切り線で区切る。

import { useEffect, useMemo, useRef, useState } from 'react';
import { BulkDeleteLauncher } from './JournalListPage';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import { MENU_GROUPS, SETTINGS_GROUPS, displayName, settingsMenuName } from '../data';
import { setSession, startKindOf, useSession } from '../store/session';
import { canOpen, type Access } from '../store/access';
import { HomeOptionsModal } from './HomeOptionsModal';
import { GROUP_COLORS } from '../lib/groupColors';

export interface FunctionGroup { key: string; label: string; note: string; danger: boolean; items: string[] }
type Group = FunctionGroup;
/** 検索対象：メインメニュー＋各種設定（Web版の追加案は除く）＋ホーム・機能一覧 */
function allGroups(a: Access): Group[] {
  // アカウントで使えない機能は出さない
  return ([
    ...MENU_GROUPS.map((g) => ({ key: g.key, label: g.label, note: '', danger: false, items: g.items })),
    ...SETTINGS_GROUPS.filter((g) => g.key !== 'web').map((g) => ({ key: 's-' + g.key, label: '各種設定 › ' + g.label, note: g.note ?? '', danger: !!g.danger, items: g.key === 'config' ? [...g.items, HOME_OPT] : g.items })),
  ] as Group[]).map((g) => ({ ...g, items: g.items.filter((l) => canOpen(l, a)) })).filter((g) => g.items.length > 0);
}
/** ホーム画面表示オプション：画面ではなくモーダルで開く（ヘッダーの各種設定と同じ。確認メモ #332） */
const HOME_OPT = 'ホーム画面表示オプション';
/** 旧名称・別名でも探せるようにする（サポートが口頭で案内しやすいように） */
const ALIASES: Record<string, string[]> = {
  [HOME_OPT]: ['ダッシュボード', '表示オプション', '最初に表示する画面'],
  伝票入力: ['仕訳伝票', '伝票', '仕訳'], 単一入力: ['単一式', '単一'], 振替入力: ['振替伝票', '振替'], 振替単一: ['振替単一式'],
  仕訳一覧: ['日記帳', '仕訳日記帳', '問合'], 勘定元帳: ['総勘定元帳', '元帳'], 資金元帳: ['元帳'], 業者元帳: ['取引先別支払一覧', '元帳', '業者元帳', '業者別支払一覧'], 業者推移: ['業者推移表'],
  月次試算: ['試算表', '試算'], 月次決算: ['決算書', '決算'], 予算対比: ['予算対比表', '予算'], 日次調査: ['同額', '不一致', '検索'], 決算調査: ['決算チェック', 'チェック'],
  充実残額: ['社会福祉充実残額', 'シミュレーター'], 預金残高: ['銀行', '口座', '通帳', '預金', '残高'], 印刷センター: ['印刷', '帳票', '一括印刷', 'まとめて印刷', '別紙', '注記', '附属明細書', '財産目録', '予算書', '決算書', '準決算書'],
  事業者: ['法人', '区分', '部門情報'], 勘定科目: ['科目', '科目設定', '科目マスター', '資金科目', '勘定費目', '資金費目', '使用科目', '使用科目設定更新', '補助簿', '明細表'], 取引先: ['取引先', '合算集計用', '業者', '業者マスター'], 摘要辞書: ['摘要', '摘要マスター', '自動補完'], 開始残高: ['残高', '繰越'], 予算: ['予算額'],
  決算附属明細書: ['附属明細書', '明細書'], 環境設定: ['動作環境', '金額書式', '動作印刷設定の読込', '他の区分の設定', '付箋', '付箋の意味'], 減価償却の環境設定: ['動作環境設定', '償却方法', '並び順項目マスタ', '備忘価額', '端数処理'], 年度更新: ['年度', '更新', '繰越'], 整合性チェック: ['伝票チェック', '科目チェック'],
  データのバックアップ: ['バックアップ', 'ピックアップ', '復元'], 小口現金: ['出納帳', '小口'], 預金出納: ['出納帳', '預金'], 収入支出: ['伺い書', '調書'], 法人印刷: ['一括印刷', '決算書', '附属明細書'],
  減価償却: ['固定資産', '償却', '帳票', 'タックシール', '固定資産を登録', '備品を登録'], 固定資産台帳: ['減価償却', '償却', '資産', '固定資産を登録'], 備品台帳: ['減価償却', '備品を登録'], '除却・売却・移管': ['減価償却', '処分', '廃棄'], 移管取込: ['減価償却'], 決算処理: ['減価償却', '償却伝票', '決算伝票'],
  繰越判断: ['収支分析表', '高額繰越', '事前協議', '前期末支払資金残高', '委託費', '繰越'], 減価償却連動: ['減価償却連動設定', '借入元金償還補助', '償還補助', '国庫補助金等特別積立金', '連動'],
  '別紙（注記・明細書・財産目録）': ['財産目録設定', '財産目録', '注記', '計算書類に対する注記', '別紙', '附属明細書'],
  共通の印刷設定: ['印刷設定', '共通の印刷設定', '決算書', '帳票選択', '様式設定', '0データ', '除外科目', '動作印刷設定の読込'], 連続定型仕訳: ['仕訳辞書', '定型', 'テンプレート'], 自動按分仕訳: ['仕訳辞書', '按分', 'テンプレート'], 特殊金額の按分率: ['仕訳辞書', '特殊金額入力'], 自動按分出力: ['仕訳辞書', '按分', 'CSV'],
};
export const matchesFunction = (key: string, q: string) => {
  const s = q.trim();
  if (!s) return true;
  return key.includes(s) || displayName(key).includes(s) || (ALIASES[key] ?? []).some((a) => a.includes(s) || s.includes(a));
};

/** 検索語で絞り込んだ分類（分類名に一致したときは、その分類の項目をすべて出す） */
function filterGroups(q: string, a: Access): Group[] {
  const s = q.trim();
  return allGroups(a).map((g) => ({ ...g, items: g.items.filter((l) => matchesFunction(l, s) || (!!s && g.label.includes(s))) })).filter((g) => g.items.length > 0);
}
const INPUT_ONLY = ['単一入力', '伝票入力', '振替入力', '振替単一'];

/* ---------------- 重要度（確認メモ #241：▲＝高、△＝中、無印＝低） ---------------- */
type Priority = 'high' | 'mid';
const PRIORITY: Record<string, Priority> = { 伝票入力: 'high', 印刷センター: 'high', 小口現金: 'high', 固定資産台帳: 'high', 預金出納: 'high', 決算調査: 'mid', 予算: 'mid' };
const PRIORITY_LABEL: Record<Priority, string> = { high: '重要度：高', mid: '重要度：中' };

/** 分類ごとのアイコン（24×24 の線画。一覧では大きく表示する） */
const GROUP_ICONS: Record<string, ReactNode> = {
  input: <><path d="M6 3h9l4 4v14H6z" /><path d="M15 3v4h4" /><path d="M9 12h7M9 16h7" /></>,
  ledger: <><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5z" /><path d="M20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5z" /><path d="M6.5 8h2.5M6.5 11h2.5M15.5 8h2M15.5 11h2" /></>,
  trend: <><path d="M3 3v18h18" /><path d="M7 15l4-4 3 3 6-7" /><path d="M16 7h4v4" /></>,
  compare: <><rect x="3.5" y="4" width="17" height="16" rx="1.5" /><path d="M3.5 9h17M3.5 14.5h17M9.5 9v11" /></>,
  print: <><path d="M7 8V3h10v5" /><path d="M7 17H4a1 1 0 0 1-1-1v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1h-3" /><path d="M7 13h10v8H7z" /></>,
  dep: <><path d="M4 21V8.5L12 3l8 5.5V21" /><path d="M9.5 21v-6h5v6" /><path d="M3 21h18" /></>,
  cash: <><path d="M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h10v3" /><path d="M20 12h-4a2 2 0 0 0 0 4h4" /></>,
  audit: <><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /><path d="M8 11l2 2 4-4" /></>,
  's-master': <><ellipse cx="12" cy="5.5" rx="7" ry="2.5" /><path d="M5 5.5v13c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-13" /><path d="M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5" /></>,
  's-config': <><path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1" /><circle cx="15" cy="6" r="2" /><circle cx="9" cy="12" r="2" /><circle cx="17" cy="18" r="2" /></>,
  's-register': <><rect x="8" y="3" width="12" height="14" rx="1.5" /><path d="M16 17v2.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 4 19.5v-11A1.5 1.5 0 0 1 5.5 7H8" /><path d="M11 8h6M11 12h6" /></>,
  's-maint': <><path d="M14.7 6.3a4 4 0 0 0 5 5L21 13l-8 8-3-3 6.7-6.7a4 4 0 0 1-5-5L10 4.6 4.6 10" /><path d="M3 21l6-6" /></>,
  // 減価償却のホーム（確認メモ #244）
  'd-asset': <><path d="M4 21V8.5L12 3l8 5.5V21" /><path d="M9.5 21v-6h5v6" /><path d="M3 21h18" /></>,
  'd-equip': <><path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z" /><path d="M3 7.5 12 12l9-4.5M12 12v9" /></>,
  'd-move': <><path d="M4 8h14" /><path d="M14 4l4 4-4 4" /><path d="M20 16H6" /><path d="M10 12l-4 4 4 4" /></>,
  'd-closing': <><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M8.5 7h7" /><path d="M8.5 11h.01M12 11h.01M15.5 11h.01M8.5 14.5h.01M12 14.5h.01M15.5 14.5h.01M8.5 18h.01M12 18h.01M15.5 18h.01" /></>,
  'd-setting': <><path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1" /><circle cx="15" cy="6" r="2" /><circle cx="9" cy="12" r="2" /><circle cx="17" cy="18" r="2" /></>,
  's-update': <><rect x="3.5" y="5" width="17" height="15" rx="1.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /><path d="M15 14.5a3 3 0 1 1-1-2.2" /><path d="M14.5 11.5v1.5H13" /></>,
};
const DEFAULT_ICON: ReactNode = <><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M8 9h8M8 13h8M8 17h5" /></>;

/** ボタン名を本体と後ろのカッコ書きに分ける。半角のカッコも全角にそろえる（例「固定資産管理台帳(新会計版)」）。
 *  「移管(元)固定資産一覧表」のように名前の途中のカッコは分けない（カッコのあとが 4 文字までなら後ろのカッコ書きとみなす） */
export function splitParen(name: string): [string, string] {
  const m = name.match(/^(.+?)([（(][^（()）]*[）)])(.*)$/);
  if (!m || m[3].length > 4) return [name, ''];
  return [m[1], (m[2] + m[3]).replace('(', '（').replace(')', '）')];
}

/* ---------------- 全機能の一覧（分類ごと） ----------------
 *  分類ごとに、左に大きなアイコンと分類名、右にその分類の機能を文字のリンクで並べる。
 *  先頭の機能と重要度・高の機能（確認メモ #241）は大きな見出しの文字、重要度・中はやや大きい文字にする。 */
export function FunctionDirectory({ groups, onNavigate, first, minCol = 270, cols, pairs, trio, stacked, wide, big, fav, tiles, links, cards, accent, nameOf, extras, colored }: { /** 1 つのマスに上下に重ねて置く分類（上の分類のキー → 下の分類のキー） */ pairs?: Record<string, string>; /** 2 列分の場所に置く 3 つの分類：上段に左・右を同じ高さで並べ、下段の 1 つを 2 列分の幅にする */ trio?: [left: string, right: string, below: string]; /** 分類のアイコンを機能ごとの色で囲む（ホームだけ。ほかの画面の機能一覧は色を付けない） */ colored?: boolean;  /** 分類のカードの左下に置く小さな操作（例：日記帳・元帳の一括削除。確認メモ #261） */ extras?: Record<string, ReactNode>; /** 分類ごとに独立したボックス（白い枠）にして、間に余白をとって並べる（仕切り線は使わない） */ cards?: boolean; /** 機能を枠なしのテキストリンクで 1 列に並べ、項目の間に点線を入れる（星は文字のすぐ右） */ links?: boolean; /** 機能を 2 列のタイル型のボタン（名前を中央、星をタイルの下）で並べる。fav と一緒に使う */ tiles?: boolean; /** アイコン・分類名・ボタンの文字を大きくする（ホームの 1 段目） */ big?: boolean; /** お気に入りの星（ボタンの枠の中。押すと登録・解除。登録済みは金の星、未登録は灰色の星。big と一緒に使うと 2 列のタイルにして星を下に常に出す） */ fav?: boolean; groups: Group[]; onNavigate: (label: string) => void; accent: string; /** 検索中：Enter で開く先頭の項目（強調表示） */ first?: string; /** 列の最小幅 */ minCol?: number; /** 列の数を固定するとき（既定は幅に合わせて自動） */ cols?: number; /** 分類のアイコンと名前を上に置き、機能のボタンをその下に横幅いっぱいで並べる（列が狭いとき。横幅いっぱいの分類も同じ見出しの形） */ stacked?: boolean; /** 横幅いっぱいに置く分類と、その機能を並べる列の数（項目の多い分類。例 減価償却の帳票） */ wide?: Record<string, number>; /** ボタンに出す名前（会計以外の画面で使うとき。既定は会計の表示名） */ nameOf?: (label: string) => string }) {
  const session = useSession();
  const kind = startKindOf(session);
  const favs = session.favorites;
  const toggleFav = (l: string) => setSession({ favorites: favs.includes(l) ? favs.filter((x) => x !== l) : [...favs, l] });
  const tint = (pct: number) => 'color-mix(in srgb, ' + accent + ' ' + pct + '%, #fff)';
  const LINE = '1px solid #e3e9ee';
  // ボタンと見出しのマウスオーバー（使えない項目・検索で強調中の項目は変えない）
  const css = '[data-fn-btn]:not([data-link]):not([data-off]):not([data-hit]):hover,[data-fn-row]:hover [data-fn-btn]:not([data-link]):not([data-off]):not([data-hit]){border-color:var(--fn-accent)!important;color:var(--fn-accent)!important;background:var(--fn-tint)!important}'
    + '[data-fn-btn][data-danger]:not([data-link]):not([data-off]):not([data-hit]):hover,[data-fn-row]:hover [data-fn-btn][data-danger]:not([data-link]):not([data-off]):not([data-hit]){border-color:#c0392b!important;color:#c0392b!important;background:#fdf1ee!important}'
    + '[data-fn-btn][data-link]:not([data-off]):hover,[data-fn-btn][data-link]:not([data-off]):focus-visible{color:var(--fn-accent)!important;text-decoration:underline;text-underline-offset:3px}'
    // お気に入りの星（ボタンの枠の中）：一覧の行では、登録していない項目はマウスを載せたとき（キーボードで選んだとき）だけ灰色の星を出す。大きいタイルは常に出す
    + '[data-fn-row]:hover [data-fav-star],[data-fav-star]:focus-visible{opacity:1!important}'
    + '[data-fav-star]:not([data-on]):hover{color:#9aa5b1!important}';
  return (
    // 仕切り線：各分類の上と左に線を引き、外周の線は外側の枠で隠す（内側の仕切りだけが見える）
    <div style={{ overflow: cards ? 'visible' : 'hidden' }}>
      <style>{css}</style>
      <div data-function-directory style={{ display: 'grid', gridTemplateColumns: cols ? `repeat(${cols}, minmax(0, 1fr))` : `repeat(auto-fill, minmax(${minCol}px, 1fr))`, margin: cards ? 0 : '-1px 0 0 -1px', gap: cards ? 14 : undefined, ['--fn-accent' as string]: accent, ['--fn-tint' as string]: tint(8) } as CSSProperties}>
        {groups.length === 0 && <div style={{ gridColumn: '1 / -1', padding: 30, textAlign: 'center', color: '#9aa5b1', fontSize: 14 }}>該当する機能がありません。別の言葉でお試しください。</div>}
        {(() => { const card = (g: FunctionGroup) => {
          // 分類のアイコンは既存システムの機能ごとの色で囲み、分類名もその色にする（年度更新は赤）
          const color = g.danger || !colored ? undefined : GROUP_COLORS[g.key];
          const ink = g.danger ? '#c0392b' : color ? color.ink : accent;
          // 分類名は「各種設定 › マスター設定」のように長いものを 2 行に分ける
          const [l1, l2] = g.label.includes(' › ') ? g.label.split(' › ') : [g.label, ''];
          const wideCols = wide?.[g.key];
          const top = !!stacked;
          // ホームの 1 段目：機能を 2 列のタイル（名前を中央、星をタイルの下）で並べる
          const tile = !!tiles && !!fav;
          // ホームの機能一覧：機能を枠なしのテキストリンクで 1 列に並べ、項目の間に点線を入れる（1 段目は文字を大きく）
          const link = !!links;
          // ホームの 1 段目：機能の列を分類の枠の高さいっぱいに伸ばし、各行の高さを均等にそろえる
          const fill = !!big && !stacked && !tile && !wideCols;
          return (
            <div key={g.key} data-function-group={g.key} style={{ /* 年度更新の赤い枠は、となりの枠に合わせて縦に伸ばさない */ alignSelf: cards && g.danger ? 'start' : undefined, display: 'grid', gridTemplateColumns: top ? 'minmax(0, 1fr)' : big ? '120px minmax(0, 1fr)' : '104px minmax(0, 1fr)', gridColumn: wideCols ? '1 / -1' : undefined, columnGap: 12, rowGap: 12, alignItems: fill ? 'stretch' : 'start', alignContent: fill ? 'stretch' : 'start', padding: top ? '16px 16px 18px' : cards ? '18px 16px 18px 8px' : '18px 14px 18px 6px', ...(cards ? { border: '1px solid #dde4ea', borderRadius: 14, boxShadow: '0 4px 16px rgba(30,50,70,.05)', background: g.danger ? '#fdf7f5' : '#fff' } : { borderTop: LINE, borderLeft: LINE, background: g.danger ? '#fdf7f5' : undefined }) }}>
              <div title={g.note || undefined} style={{ display: 'flex', flexDirection: top ? 'row' : 'column', alignItems: 'center', gap: top ? 10 : 8, textAlign: top ? 'left' : 'center' }}>
                {color ? (
                  // 既存システムの色の角丸の枠でアイコンを囲む
                  <span data-group-icon style={{ flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', width: top ? (big ? 44 : 38) : big ? 68 : 58, height: top ? (big ? 44 : 38) : big ? 68 : 58, borderRadius: top ? 10 : 16, background: color.bg, border: '1px solid color-mix(in srgb, ' + color.ink + ' 22%, ' + color.bg + ')' }}>
                    <svg width={top ? (big ? 28 : 24) : big ? 44 : 36} height={top ? (big ? 28 : 24) : big ? 44 : 36} viewBox="0 0 24 24" fill="none" stroke={color.ink} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{GROUP_ICONS[g.key] ?? DEFAULT_ICON}</svg>
                  </span>
                ) : <svg width={top ? (big ? 40 : 34) : big ? 64 : 52} height={top ? (big ? 40 : 34) : big ? 64 : 52} viewBox="0 0 24 24" fill="none" stroke={ink} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{GROUP_ICONS[g.key] ?? DEFAULT_ICON}</svg>}
                <div data-group-title style={{ fontSize: top ? (big ? 17 : 15) : big ? 16 : 13, fontWeight: 800, color: ink, lineHeight: 1.35, whiteSpace: 'nowrap' }}>
                  {l2 ? <><span style={{ display: 'block', fontSize: 11, fontWeight: 700, color: ink, opacity: 0.7 }}>{l1}</span>{l2}</> : l1}
                </div>
                {extras?.[g.key] && <div data-group-extra style={{ marginTop: 'auto', alignSelf: 'flex-start', paddingTop: 8 }}>{extras[g.key]}</div>}
              </div>
              {/* 機能はすべて同じ形のボタンで、1 行に 1 つ（横幅いっぱいの分類は、指定の列の数で並べる） */}
              <div style={wideCols || tile ? { display: 'grid', gridTemplateColumns: `repeat(${wideCols || 2}, minmax(0, 1fr))`, gap: tile ? 8 : 6, minWidth: 0 } : fill ? { display: 'grid', gridAutoRows: '1fr', gap: link ? 0 : 6, minWidth: 0 } : { display: 'flex', flexDirection: 'column', gap: link ? 0 : 6, minWidth: 0 }}>
                {g.items.map((l, idx) => {
                  const off = INPUT_ONLY.includes(l) && kind !== '入力区分';
                  const hit = first === l;
                  const pr = PRIORITY[l];
                  const name = nameOf ? nameOf(l) : g.key.startsWith('s-') ? settingsMenuName(l) : displayName(l);
                  const tip = off ? kind + 'で起動中は利用できません' : hit ? 'Enter でこの画面を開きます' : pr ? PRIORITY_LABEL[pr] : undefined;
                  // 名前の後ろのカッコの部分（例「日記帳（仕訳一覧）」の（仕訳一覧））は、改行して下の行に小さく細く出す
                  const [main, sub] = splitParen(name);
                  const on = favs.includes(l);
                  const button = (
                    <button key={l} type="button" className={link ? undefined : 'btn-outline'} data-fn-btn data-link={link || undefined} data-off={off || undefined} data-hit={hit || undefined} data-danger={g.danger || undefined} data-menu={'機能:' + l} data-priority={pr} onClick={() => onNavigate(l)} title={tip}
                      style={link ? { display: 'block', flex: '0 1 auto', minWidth: 0, padding: big ? '9px 2px' : '7px 2px', border: 'none', borderRadius: 4, background: hit ? '#eaf5ef' : 'transparent', boxShadow: hit ? '0 0 0 2px rgba(31,122,82,.22)' : 'none', color: off ? '#b3bcc5' : g.danger ? '#c0392b' : '#22303c', fontSize: big ? 16 : 14, fontWeight: big ? 600 : 500, lineHeight: 1.4, textAlign: 'left', fontFamily: 'inherit', cursor: 'pointer' } : { display: 'flex', flexDirection: tile ? 'column' : 'row', alignItems: 'center', justifyContent: tile ? 'flex-start' : 'space-between', gap: 6, width: '100%', boxSizing: 'border-box', padding: tile ? (big ? '14px 10px 40px' : '10px 8px 32px') : fav ? (big ? '9px 34px 9px 14px' : '6px 30px 6px 12px') : big ? '8px 10px 8px 14px' : '6px 8px 6px 12px', minHeight: tile ? (big ? 92 : 72) : undefined, flex: 1, minWidth: 0, border: '1px solid ' + (hit ? '#1f7a52' : off ? '#e3e8ec' : g.danger ? '#f2c9c2' : '#d5dde4'), borderRadius: tile ? 12 : 8, background: hit ? '#eaf5ef' : off ? '#f7f9fa' : '#fff', boxShadow: hit ? '0 0 0 2px rgba(31,122,82,.22)' : '0 1px 1px rgba(34,48,60,.04)', color: off ? '#b3bcc5' : g.danger ? '#c0392b' : '#22303c', fontSize: big ? 16 : 14, fontWeight: tile ? 500 : 600, lineHeight: 1.4, textAlign: tile ? 'center' : 'left', fontFamily: 'inherit', cursor: 'pointer' }}>
                      <span style={{ minWidth: 0 }}>{sub ? <>{main}<span data-fn-sub style={{ display: 'block', fontSize: 12, fontWeight: 400, opacity: 0.75 }}>{sub}</span></> : name}</span>
                      {!fav && <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ flex: 'none', opacity: 0.4 }}><path d="M9 6l6 6-6 6" /></svg>}
                    </button>
                  );
                  if (!fav) return button;
                  return (
                    <div key={l} data-fn-row style={{ position: 'relative', display: 'flex', alignItems: link ? (fill ? 'center' : 'flex-start') : 'stretch', gap: 2, minWidth: 0, borderTop: link && idx > 0 ? '1px dashed #cdd5dc' : undefined }}>
                      {button}
                      <button type="button" data-fav-star data-on={on || undefined} onClick={() => toggleFav(l)} aria-pressed={on} aria-label={(on ? 'お気に入りから外す：' : 'お気に入りに追加：') + name} title={on ? 'お気に入りメニューから外します' : 'お気に入りメニューに追加します'}
                        style={{ ...(link ? { flex: 'none', marginLeft: 'auto', width: big ? 22 : 20, height: 22, marginTop: fill ? 0 : 6, fontSize: big ? 17 : 15 } : tile ? { position: 'absolute', left: '50%', bottom: big ? 8 : 6, transform: 'translateX(-50%)', width: 30, height: big ? 28 : 24, fontSize: big ? 24 : 19 } : { position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)', width: 22, height: 22, fontSize: 16 }), padding: 0, border: 'none', borderRadius: 6, background: 'transparent', color: on ? '#d9a520' : '#c5cbd1', lineHeight: 1, cursor: 'pointer', fontFamily: 'inherit', opacity: on || (tile && big) ? 1 : 0, transition: 'opacity .12s, color .12s' }}>★</button>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        };
        const at = (k?: string) => groups.find((x) => x.key === k);
        const lower = new Set(Object.entries(pairs ?? {}).filter(([top]) => at(top)).map(([, b]) => b));
        // 3 つがそろっているときだけ組む（使える機能の制限や検索で欠けたときは、ふつうの並びにする）
        const set = trio && trio.every((k) => at(k)) ? trio : null;
        return groups.filter((g) => !lower.has(g.key) && !(set && (g.key === set[1] || g.key === set[2]))).map((g) => {
          if (set && g.key === set[0]) return (
            <div key={g.key} data-fn-trio style={{ gridColumn: 'span 2', display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gridTemplateRows: '1fr auto', gap: 14, minWidth: 0 }}>
              {card(g)}{card(at(set[1])!)}<div style={{ gridColumn: '1 / -1', display: 'grid', minWidth: 0 }}>{card(at(set[2])!)}</div>
            </div>
          );
          const below = at(pairs?.[g.key]);
          return below ? <div key={g.key} style={{ display: 'grid', gridTemplateRows: '1fr auto', gap: 14, minWidth: 0 }}>{card(g)}{card(below)}</div> : card(g);
        }); })()}
      </div>
    </div>
  );
}

/* ---------------- ホームの機能一覧（検索ボックス＋全機能の一覧） ----------------
 *  見出し（ホーム・年度・区分）と小さめの検索ボックスを一覧のカードのすぐ上に、帯や枠を付けずに置く。検索は一覧の絞り込みだけで、「開く」はなくした。
 *  どの分類も、アイコンと分類名を左に縦に置き、右に機能を枠なしのテキストリンクで 1 列に並べる（項目の間に点線）。
 *  1 段目はアイコンと文字を大きくし、行を枠の高さいっぱいに均等に伸ばす。星は行の右端にそろえる。
 *  1 段目に「伝票入力」「日記帳・元帳」「印刷」をアイコンと文字を大きくして並べ、ほかの分類を 2 段×4 列で並べる。
 *  項目の少ない 調査・チェックと小口・預金、登録機能と年度更新 は、1 つのマスに上下に重ねる。年度更新はヘッダーのボタンをなくしたので一覧に出す（確認メモ #566）。
 * 左メニューの「機能から探す」画面はホームと同じため廃止。 */
const HOME_TOP = ['input', 'ledger', 'print'];
export function FinderPanel({ accent, onNavigate, onSearch }: { accent: string; onNavigate: (label: string) => void; /** 検索で絞り込んでいるか（ホームは絞り込み中に FAQ・バナーを隠す） */ onSearch?: (searching: boolean) => void }) {
  const [q, setQ] = useState('');
  const [homeOpt, setHomeOpt] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const s = useSession();
  const go = (label: string) => { if (label === HOME_OPT) setHomeOpt(true); else onNavigate(label); };
  // 年度更新はホームに出さない（ヘッダーの案内と各種設定から開く。確認メモ #584）
  const groups = useMemo(() => filterGroups(q, s.access).filter((g) => g.key !== 's-update'), [q, s.access]);
  const total = groups.reduce((a, g) => a + g.items.length, 0);
  const searching = !!q.trim();
  useEffect(() => { onSearch?.(searching); }, [searching, onSearch]);
  const top = groups.filter((g) => HOME_TOP.includes(g.key));
  const rest = groups.filter((g) => !HOME_TOP.includes(g.key));
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    // 日本語の変換確定の Enter は無視する。Esc で入力を消す
    if (e.nativeEvent.isComposing || (e.nativeEvent as unknown as { keyCode: number }).keyCode === 229) return;
    if (e.key === 'Escape' && q) { e.preventDefault(); setQ(''); }
  };
  return (
    <div data-finder-wrap style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* タイトル部：ホーム・年度・区分（左）と、機能から探す（右）。一覧のカードの外（すぐ上）に、帯や枠を付けずに置く */}
      <div data-home-head style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '0 4px' }}>
        <h1 style={{ margin: 0, fontFamily: "'Zen Kaku Gothic New', sans-serif", fontWeight: 700, fontSize: 21, color: '#1c2a36' }}>ホーム</h1>
        <span style={{ fontSize: 14, color: '#5b6875' }}>{s.fiscalYear}　{s.division}</span>
        {/* お気に入りの登録方法（小さく添える） */}
        <span data-fav-hint title="未登録の機能の★は、マウスを載せると表示されます。もう一度押すとお気に入りから外れます" style={{ fontSize: 12, color: '#7a8794', whiteSpace: 'nowrap' }}><span aria-hidden style={{ color: '#d9a520', fontSize: 14 }}>★</span> を押すと、左のメニューの「お気に入りメニュー」に追加されます</span>
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 10 }}>
          <span aria-hidden style={{ flex: 'none', width: 26, height: 26, borderRadius: '50%', background: accent, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></svg>
          </span>
          <label htmlFor="finder-input" style={{ fontWeight: 700, fontSize: 14, color: '#1c2a36', whiteSpace: 'nowrap' }}>機能から探す</label>
          <div className="finder-bar" style={{ display: 'flex', alignItems: 'center', gap: 8, width: 300, padding: '3px 6px 3px 14px', border: '2px solid ' + accent, borderRadius: 999, background: '#fff' }}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={accent} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ flex: 'none' }}><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></svg>
            <input
              id="finder-input"
              ref={inputRef}
              className="search-input no-ring"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={onKey}
              placeholder="ここに入力して探す"
              title="画面の名前や、やりたいこと（例：試算表、科目、バックアップ）を入力すると、下の一覧を絞り込みます"
              autoComplete="off"
              style={{ flex: 1, minWidth: 0, border: 'none', outline: 'none', fontSize: 14, fontFamily: 'inherit', background: 'transparent', color: '#22303c', padding: '6px 0' }}
            />
            {q && <button type="button" aria-label="入力を消す" onClick={() => { setQ(''); inputRef.current?.focus(); }} style={{ flex: 'none', width: 22, height: 22, borderRadius: '50%', border: 'none', background: '#e6ecf0', color: '#5b6875', fontSize: 12, lineHeight: 1, cursor: 'pointer', fontFamily: 'inherit' }}>×</button>}
          </div>
          {searching && <span role="status" style={{ fontSize: 12, color: '#4d5b68', whiteSpace: 'nowrap' }}><b style={{ color: '#22303c' }}>{total}</b> 件</span>}
        </div>
      </div>
      <section data-finder-search data-finder-panel style={{ ['--finder-accent' as string]: accent } as CSSProperties}>
      {/* 1 段目：伝票入力・日記帳・元帳・印刷（大きく）／2・3 段目：ほかの分類（2 段×4 列。項目の少ない分類は上下に重ねる） */}
      <div style={{ display: 'grid', gap: 14 }}>
        {top.length > 0 && <FunctionDirectory groups={top} onNavigate={go} accent={accent} cols={3} big links fav cards colored extras={{ ledger: <BulkDeleteLauncher /> }} />}
        {(rest.length > 0 || top.length === 0) && <FunctionDirectory groups={rest} onNavigate={go} accent={accent} cols={4} links fav cards colored trio={['compare', 'audit', 'cash']} />}
      </div>
      </section>
      <HomeOptionsModal open={homeOpt} onClose={() => setHomeOpt(false)} accent={accent} />
    </div>
  );
}
