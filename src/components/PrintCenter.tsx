// 帳票の印刷（提案C／依頼書 5.1.1・5.5.1・6.3・6.5）
//   印刷の流れは「出力先（基本条件つき）と詳細設定のタブ」に統一（確認事項「印刷の画面遷移の統一」。枠は PrintSteps と共通）。
//   帳票選択は印刷画面に入れない。帳票は印刷画面を開く前（各画面の「印刷 ▾」、帳票の印刷の一覧）で決める。期間・区分は詳細設定の先頭に置く。
//   詳細設定は影響範囲で分けて表示する：
//     ① この帳票の詳細設定（帳票個別。現行の画面の枠ごとにチェック・ラジオ・選択を描き分ける）
//     ② 決算書 共通印刷設定から使う設定（共通印刷設定＝有 の帳票だけ。「共通の印刷設定を反映」「決算書 共通印刷設定を開く」を置く。確認メモ #238）
//     ③ 動作環境から引き継ぐ設定（全区分共通／区分ごと。確認のみ）
//   帳票の一覧（中区分 › 小区分 › 帳票）は printCatalog.ts、画面は PrintCenterPage.tsx。
//   各帳票画面には PrintButton を置き、画面内から同じ流れを開く（5.1.1）。
//   金額は動作環境の金額書式（桁区切り・負数の表記と色）で表示し、0円行は「0データを表示しない」に従って省く（6.5）。

import { ShushiBunsekiSetup, analysisTable, useAnalysisRows } from './ShushiBunsekiSetup';
import { InnerGraphSetup, type InnerGraphKind } from './InnerGraphSetup';
import { SubLedgerPick, subPickCount, subPickTable } from './SubLedgerPick';
import { useEffect, useId, useMemo, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { FISCAL_MONTHS, FiscalMonthTabs } from './FiscalMonthTabs';
import { lastDayOf, monthsIn, type Period } from '../lib/period';
import type { MonthFilter } from '../types';
import { Modal } from './Modal';
import { TD, TH } from './ReportShell';
import { ToastView, useToast } from './Toast';
import { Field, IconButton, Notice, SettingsShell, Toggle, btn, card, cardHead, input, lbl, numInput, HelpTip } from './ui';
import { ExportDialog, runExport, type ExportKind, type ExportSpec } from './ExportDialog';
import { ScreenPrintMenu } from './ScreenPrintMenu';
import { TargetCombo } from './TargetCombo';
import { AreaPickDialog, toAreaRows, type AreaRow, DisplaySettingDialog, FUND_GROUPS, FormatDialog, InnerFormatDialog, RemarkDialog, STD_INNER_PRINT, formatSummary, stdFormat, type FormatSpec, type InnerPrintFormat, type PrintFormat } from './PrintDetailDialogs';
import { PrintSteps, type ExtraTab, type OutKind } from './PrintSteps';
import { LoadDivisionSettings } from './DivisionSettingsLoad';
import { ALT_TITLE, COMMON_LINK, FORM_GROUPS, LIST_SEP, MM_SPIN, usesAltTitle, REPORTS, formEnabled, omittable, type DetailItem, type DetailSection, type DetailValue, type ReportDef } from './printCatalog';
import { goScreen } from '../lib/nav';
import { ACCOUNT_META } from '../lib/accounts';
import { ACCOUNTS, GRAPH_PARTS, GRAPH_TREES, displayName } from '../data';
import { DEFAULT_INNER_FORMAT, PRINT_ITEMS, divisionLabel, flattenDivisions, fusenLabel, setSession, startKindOf, useSession, type EnvSettings, type InnerFormat, type PrintCommon, type Session } from '../store/session';

export { CATS, FORM_GROUPS, REPORTS, formEnabled } from './printCatalog';
export type { ReportDef } from './printCatalog';

/** 印刷・出力に使う表データ（各画面の実データ、または帳票ごとのサンプル） */
export interface TableData { header: string[]; rows: (string | number)[][]; }
/** 帳票名からサンプルの表（科目／当月／累計）を作る。本番では各帳票の集計結果が入る。
 *  0円行・負数の表示を確認できるよう、5行目を 0 円、10行目の当月を負数にしている */
export function sampleReportData(name: string, n = 14): TableData {
  // 収支分析表は［設定・編集］で決めた行の構成で作る（確認メモ #465）
  if (name === '収支分析表') return analysisTable();
  const names = ACCOUNTS.flatMap((g) => g.items);
  let h = 7;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const rows: (string | number)[][] = names.slice(0, n).map((acct, i) => {
    if (i === 4) return [acct, 0, 0];
    const cur = ((h + i * 7919) % 900000) + 10000;
    const total = cur * 5 + ((h + i * 131) % 50000);
    return i === 9 ? [acct, -Math.round(cur / 10), total] : [acct, cur, total];
  });
  rows.push(['合計', rows.reduce((a, r) => a + Number(r[1]), 0), rows.reduce((a, r) => a + Number(r[2]), 0)]);
  return { header: ['科目', '当月', '累計'], rows };
}
/** 出力先（OUTPUTS）→ 出力種別。画面プレビューは null */
export const outputKind = (output: string): ExportKind | null => (output === OUTPUTS[0] ? 'print' : output === OUTPUTS[2] ? 'csv' : output === OUTPUTS[3] ? 'excel' : output === OUTPUTS[4] ? 'pdf' : null);

/* ---------------- 金額の表示（依頼書 6.5） ---------------- */
type AmountEnv = Pick<EnvSettings, 'thousandsSep' | 'negativeSign' | 'negativeColor'> & Partial<Pick<EnvSettings, 'negativePos'>>;
/** 動作環境の金額書式（桁区切り・負数の記号と位置）で金額を文字列にする */
export function formatAmount(n: number, env: AmountEnv): string {
  const abs = Math.abs(n).toLocaleString('ja-JP');
  const body = env.thousandsSep === 'なし' ? abs.replace(/,/g, '') : env.thousandsSep === '点線' ? abs.replace(/,/g, '.') : abs;
  if (n >= 0) return body;
  return env.negativePos === '後' ? body + env.negativeSign : env.negativeSign + body;
}
/** 負数の表示色（動作環境：黒／赤） */
export const amountColor = (n: number, env: AmountEnv): string | undefined => (n < 0 && env.negativeColor === '赤' ? '#c0392b' : undefined);
/** 0円行（金額の列がすべて 0 の行）を省く。省いた行数も返す */
export function dropZeroRows(data: TableData): { data: TableData; dropped: number } {
  const rows = data.rows.filter((r) => { const nums = r.filter((c): c is number => typeof c === 'number'); return !(nums.length > 0 && nums.every((x) => x === 0)); });
  return { data: { header: data.header, rows }, dropped: data.rows.length - rows.length };
}

/* ---------------- 設定の影響範囲バッジ（依頼書 5.5.1／6.3） ---------------- */
export type ScopeKind = '帳票個別' | '決算書共通' | '全区分共通' | '区分ごと';
const SCOPE_STYLE: Record<ScopeKind, { bg: string; fg: string; bd: string; hint: string }> = {
  帳票個別: { bg: '#e8f0fb', fg: '#2c5f9e', bd: '#c9d9ec', hint: 'この帳票の印刷だけに影響します' },
  決算書共通: { bg: '#f1eafb', fg: '#6b3fa0', bd: '#dccdf0', hint: '決算書（共通印刷設定＝有 の帳票）の印刷に影響します' },
  全区分共通: { bg: '#e4f1f0', fg: '#1f6f6b', bd: '#bfdcd9', hint: 'システム全体（すべての区分）に影響します' },
  区分ごと: { bg: '#fff3dc', fg: '#8a5a00', bd: '#f0dcae', hint: '起動中の区分だけに影響します' },
};
export function ScopeBadge({ kind, label }: { kind: ScopeKind; label?: string }) {
  const c = SCOPE_STYLE[kind];
  return <span title={c.hint} style={{ display: 'inline-block', fontSize: 12, fontWeight: 800, padding: '2px 8px', borderRadius: 8, background: c.bg, color: c.fg, border: '1px solid ' + c.bd, whiteSpace: 'nowrap', lineHeight: 1.5 }}>{label ?? kind}</span>;
}
/** 影響範囲ごとのまとまり（見出しにバッジと説明を付けた枠） */
export function ScopeBlock({ kind, title, desc, right, children, toggle, descBelow }: { kind?: ScopeKind; title: string; desc?: ReactNode; right?: ReactNode; /** 説明文を見出しの下の行に置き、right を見出しと同じ行の右端に出す */ descBelow?: boolean; children: ReactNode; /** アコーディオン：見出し全体を押すと開閉。右端に「変更する ▾／閉じる ▴」を出す */ toggle?: { open: boolean; onToggle: () => void; openLabel?: string; closeLabel?: string } }) {
  const c = kind ? SCOPE_STYLE[kind] : { bg: '#f3f6f9', bd: '#dde4ea' };
  const fg = kind ? SCOPE_STYLE[kind].fg : '#3d4a56';
  const head = (
    <>
      {toggle && <span aria-hidden style={{ flex: 'none', width: 18, height: 18, borderRadius: 5, background: '#fff', border: '1px solid ' + c.bd, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: fg, transition: 'transform .18s', transform: toggle.open ? 'rotate(90deg)' : 'none' }}>▶</span>}
      {kind && <ScopeBadge kind={kind} />}
      <b style={{ fontSize: 14 }}>{title}</b>
      {desc && <span style={{ fontSize: 12, color: '#5b6773', ...(descBelow ? { order: 2, flexBasis: '100%' } : {}) }}>{desc}</span>}
      {(right || toggle) && (
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 6, alignItems: 'center' }}>
          {right}
          {toggle && <span data-scope-toggle aria-hidden style={{ ...btn(fg, !toggle.open, true), display: 'inline-flex', alignItems: 'center', gap: 4 }}>{toggle.open ? (toggle.closeLabel ?? '閉じる') : (toggle.openLabel ?? '変更する')}<span style={{ fontSize: 12 }}>{toggle.open ? '▴' : '▾'}</span></span>}
        </span>
      )}
    </>
  );
  return (
    <section data-scope={kind} style={{ border: '1px solid ' + c.bd, borderRadius: 12, background: '#fff' }}>
      {toggle ? (
        <button type="button" aria-expanded={toggle.open} onClick={toggle.onToggle} title={toggle.open ? 'このブロックを閉じます' : 'このブロックを開いて設定を変更します'} style={{ borderRadius: toggle.open ? '11px 11px 0 0' : 11, display: 'flex', alignItems: 'center', gap: 8, padding: '9px 12px', background: c.bg, flexWrap: 'wrap', width: '100%', border: 'none', borderBottom: toggle.open ? '1px solid ' + c.bd : 'none', textAlign: 'left', fontFamily: 'inherit', color: 'inherit', cursor: 'pointer' }}>
          {head}
        </button>
      ) : (
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '9px 12px', background: c.bg, flexWrap: 'wrap', borderRadius: '11px 11px 0 0' }}>
        {head}
      </div>
      )}
      <div style={{ padding: 12 }}>{children}</div>
    </section>
  );
}

export const OUTPUTS = ['プリンターから印刷する', '画面へプレビューする', 'エクセル互換ファイル（CSV）へ出力する', 'Excelファイル出力', 'PDFファイル出力'];

/** 一覧にない画面専用の帳票の詳細設定 */
export const SCREEN_DETAIL: DetailSection[] = [{ title: '印刷項目', items: [{ k: 'title', t: 'check', label: 'タイトルを印刷する', on: true }, { k: 'area', t: 'check', label: '区分名を印刷する', on: true }] }];
/** 画面の帳票名から印刷対象の帳票を探す。一覧にない名前は、その画面専用の帳票として扱う */
export function findReport(name: string): ReportDef {
  const exact = REPORTS.find((r) => r.name === name);
  if (exact) return exact;
  const part = REPORTS.find((r) => r.name.includes(name) || name.includes(r.name.replace(/（.*$/, '')));
  if (part) return part;
  const KEY: [RegExp, string][] = [[/日記帳|仕訳一覧/, 'j1'], [/資金元帳/, 'l2'], [/取引先元帳|取引先別支払/, 'l3'], [/元帳/, 'l1'], [/試算/, 't1'], [/予算/, 'bm1'], [/決算/, 'c1-1'], [/推移/, 'a5']];
  const hit = KEY.find(([re]) => re.test(name));
  const base = hit ? REPORTS.find((r) => r.id === hit[1]) : undefined;
  return { id: 'screen:' + name, name, cat: base?.cat ?? '画面の帳票', sub: base?.sub, scope: base?.scope, common: base?.common, detail: base?.detail ?? SCREEN_DETAIL };
}

/* ---------------- 印刷の流れ（1つのパネルで完結） ---------------- */
/** 出力先（PrintSteps）と、帳票ごとに覚えておく出力の文言（OUTPUTS）の対応 */
const OUT_OF: Record<OutKind, string> = { print: OUTPUTS[0], pdf: OUTPUTS[4], excel: OUTPUTS[3], csv: OUTPUTS[2] };
const kindOfOut = (o: string): OutKind => (o === OUTPUTS[4] ? 'pdf' : o === OUTPUTS[3] ? 'excel' : o === OUTPUTS[2] ? 'csv' : 'print');
const FONTS = ['Noto Sans JP 9pt', 'Noto Sans JP 10pt', 'Noto Sans JP 11pt', 'Noto Serif JP 10pt', 'ＭＳ 明朝 10pt', 'ＭＳ ゴシック 10pt'];
/** 備考・摘要設定を保持する単位（依頼書 3.2：1つには統合しない） */
export const REMARK_UNITS = ['法人の決算書', '拠点の決算書', 'サービス区分の資金収支計算書'];
function remarkUnitOf(s: Session): string {
  const k = flattenDivisions(s.tree).find((x) => divisionLabel(x.node) === s.division)?.node.kind;
  return k === '法人' || k === '事業区分' ? REMARK_UNITS[0] : k === 'サービス区分' || k === '小サービス区分' ? REMARK_UNITS[2] : REMARK_UNITS[1];
}
/** 備考・摘要欄を使う帳票（資金収支計算書（試算表）は使わない。確認メモ #377） */
const usesRemark = (r: ReportDef) => r.cat === '決算書' || r.cat === '準決算書' || r.cat === '予算' || (r.cat !== '試算表' && /資金収支計算書/.test(r.name));
const itemsOf = (r: ReportDef): DetailItem[] => r.detail.flatMap((sec) => sec.items);


const eraYear = (fy: string) => parseInt(fy.replace(/[^0-9]/g, ''), 10) || 8;
const monthNo = (m: string) => (m === '決' ? 3 : Number(m));
const monthYear = (fy: number, m: string) => (monthNo(m) <= 3 ? fy + 1 : fy);
const monthStart = (fy: number, m: string) => `令和${monthYear(fy, m)}年${monthNo(m)}月1日`;
const monthEnd = (fy: number, m: string) => `令和${monthYear(fy, m)}年${monthNo(m)}月${new Date(2018 + monthYear(fy, m), monthNo(m), 0).getDate()}日`;

interface FlowPrefs {
  months: string[]; from: string; to: string; range: string; scope: string; target: string;
  checks: { check: boolean; red: boolean; blue: boolean; yellow: boolean; green: boolean };
  output: string; zeroHide: boolean; title: string; detail: Record<string, DetailValue>;
  /** 月タブ（日記帳と同じ。全月・ドラッグで範囲。確認メモ #333）：選んでいる月（null＝全月）と範囲 */
  mCur?: MonthFilter; mRange?: Period | null;
  /** 科目指定（取引先元帳は取引先指定）の開始・終了（確認メモ #323・#327） */
  scopeFrom?: string; scopeTo?: string;
  /** 捺印欄に印刷する名前（最大4欄。確認メモ #310） */
  stamps?: string[];
  /** 印刷書式（印刷幅とフォント。確認メモ #314・#339・#342） */
  fmt?: PrintFormat;
  /** 予算内訳表：内訳書－印刷書式・表示区分（確認メモ #345・#346） */
  innerFmt?: InnerPrintFormat; areas?: (AreaRow | string)[];
  /** 予算書：科目ごとの摘要（確認メモ #343） */
  remarks?: Record<string, string>;
  /** 科目毎の表示設定（印刷位置の「科目毎に指定」。確認メモ #338） */
  disp?: Record<string, boolean>;
  /** 科目別消費税区分別集計表：印刷する勘定科目・資金科目（true＝印刷する。初期は未選択。確認メモ #366） */
  acctSel?: Record<string, boolean>; fundSel?: Record<string, boolean>;
  /** 基本条件のリストボックスで選んだもの（取引先内訳表の印刷科目。確認メモ #413） */
  basicSel?: string[];
  /** 経年推移グラフ：グラフにする科目（キーは 部:行番号。未設定のときは各部の最上位の科目。確認メモ #406） */
  graphSel?: Record<string, boolean>;
}
/** 印刷書式の中身（現行「印刷書式設定」。帳票ごとに印刷幅の有無と初期値、フォントの行が違う） */
function formatSpecOf(r: ReportDef): FormatSpec | null {
  if (r.id === 'j1') return { rows: ['name', 'amount', 'remark'] };
  if (r.cat === '試算表') return { widths: ['49', '22'], rows: ['name', 'amount'] };
  if (r.id === 'bm1') return { widths: ['70', '26'], rows: ['name', 'amount'] };
  if (r.cat === '予算' && r.budget && !r.rangeSumOnly) return { widths: ['60', '25'], rows: ['name', 'amount', 'remark'] };
  // 科目別消費税区分別集計表（現行の「印刷書式」：科目名 81mm・金額 25mm、ＭＳ 明朝 9）
  if (r.id === 'x3') return { widths: ['81', '25'], rows: ['name', 'amount'] };
  // 前年度同月対比表・３期連続資金収支比較表：現行の「印刷書式設定」（科目名 20mm・金額 13mm、ＭＳ 明朝 7／8、用紙サイズ・用紙方向。確認メモ #409・調査D）
  if (r.id === 'a7' || r.id === 'a8') return { widths: ['20', '13'], rows: ['name', 'amount'], fonts: { name: ['ＭＳ 明朝', '7'], amount: ['ＭＳ 明朝', '8'] }, paper: true };
  return null;
}
/** 捺印欄の欄の数：仕訳伝票（伝票式）は 5 欄、そのほかは 4 欄（確認メモ #322） */
const stampMaxOf = (r: ReportDef) => (r.id === 'j2' ? 5 : 4);
/** 捺印欄の初期値：伝票・元帳は最後の欄が「担当者」（現行どおり）。仕訳日記帳などは空 */
const stampDefault = (r: ReportDef): string[] => {
  const n = stampMaxOf(r);
  const tanto = r.id !== 'j1';
  return Array.from({ length: n }, (_, i) => (tanto && i === n - 1 ? '担当者' : ''));
};
/** 伝票は「捺印欄を印刷する」の項目がなく、［捺印欄］ボタンだけを置く */
const stampButtonOnly = (r: ReportDef) => r.id === 'j2' || r.id === 'j3';
/** 捺印欄 1欄の文字数（現行は 6 バイト＝全角 3 文字） */
const STAMP_LEN = 3;
/** チェック項目の右に置くボタン（捺印欄・脚注編集など）。チェックが ON のときだけ押せる */
export interface DetailButton { label: string; onClick: () => void; note?: string; title?: string; /** チェックや選択に関係なく、いつでも押せる（表示設定など） */ always?: boolean; /** 押せない（ほかの項目との連動） */ disabled?: boolean }
/** 半角1・全角2 で数えて max バイトまでに切る（現行の入力欄の文字数制限） */
function clipBytes(v: string, max: number): string {
  let n = 0, out = '';
  for (const ch of v) { n += /[ -~｡-ﾟ]/.test(ch) ? 1 : 2; if (n > max) break; out += ch; }
  return out;
}
/** 帳票ごとの印刷条件（この帳票の詳細設定）。開き直しても前回の条件を引き継ぐ */
const PREFS = new Map<string, FlowPrefs>();
/** 共通印刷設定＝有 の帳票：決算書 共通印刷設定の値のうち、この帳票の詳細設定にある項目（「共通の印刷設定を反映」で写す） */
export function commonValues(r: ReportDef, common: PrintCommon): Record<string, DetailValue> {
  return Object.fromEntries(itemsOf(r).filter((it) => it.k in COMMON_LINK).map((it): [string, DetailValue | undefined] => [it.k, COMMON_LINK[it.k](common)]).filter((x): x is [string, DetailValue] => x[1] !== undefined));
}
const initDetail = (r: ReportDef, common: PrintCommon): Record<string, DetailValue> => ({
  ...Object.fromEntries(itemsOf(r).flatMap((it): [string, DetailValue][] => (it.t === 'font' ? [[it.k, it.def], [it.k + 'Size', it.size]] : [[it.k, it.t === 'check' ? !!it.on : it.def ?? '']]))),
  ...(r.common && !r.ownInit ? commonValues(r, common) : {}),
});
/** 決算書・準決算書：期間の最初の月は 4月で固定（確認メモ #352） */
/** 最初の月を4月で固定する帳票（決算書・準決算書・別紙。別紙は確認メモ #464） */
const fixedStart = (r: ReportDef) => r.cat === '決算書' || r.cat === '準決算書' || r.cat === '別紙';
const defaultPrefs = (r: ReportDef, fy: number, common: PrintCommon): FlowPrefs => ({
  ...(fixedStart(r) ? { mCur: '8', mRange: { from: '4/1', to: '8/31' } } : {}),
  months: r.annual ? [] : fixedStart(r) ? monthsIn({ from: '4/1', to: '8/31' }) : ['8'], from: monthStart(fy, r.annual || fixedStart(r) ? '4' : '8'), to: monthEnd(fy, r.annual ? '3' : '8'), range: '範囲指定の合計を印刷', scope: '全て', target: '起動中の区分',
  checks: { check: false, red: false, blue: false, yellow: false, green: false },
  output: r.outs ? OUT_OF[r.outs[0]] : OUTPUTS[0], zeroHide: r.noZero ? false : r.zero ?? !!common.items.zero, title: r.title ?? r.name, detail: initDetail(r, common),
});

/** リストボックス（項目ごとにチェックを付けて複数選ぶ。全てON・全てOFF つき。確認メモ #405／#410／#413） */
export function PickList({ label, options, value, onChange, rows = 8, disabled, accent, max }: { label?: string; options: string[]; value: string[]; onChange: (v: string[]) => void; rows?: number; disabled?: boolean; accent: string; /** 同時に選べる数の上限。上限に達したら、選んでいない項目は選べなくする（確認メモ #553） */ max?: number }) {
  const put = (x: string[]) => onChange(options.filter((o) => x.includes(o)));
  const n = options.filter((o) => value.includes(o)).length;
  const full = max != null && n >= max;
  return (
    <div data-pick-list style={{ display: 'grid', gap: 4 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        {label && <span style={{ fontSize: 12, fontWeight: 700, color: disabled ? '#b4bfca' : '#8290a0' }}>{label}</span>}
        <span data-list-count style={{ fontSize: 12, color: full ? '#8a5a00' : '#8290a0', fontWeight: full ? 700 : 400 }}>{max != null ? `${n} / ${max} 件まで選べます` : `${n} / ${options.length} 件`}</span>
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 4 }}>
          {max == null && <button type="button" data-list-all-on disabled={disabled} onClick={() => put(options)} style={btn('#5b6773', false, true)}>全てON</button>}
          <button type="button" data-list-all-off disabled={disabled} onClick={() => put([])} style={btn('#5b6773', false, true)}>全てOFF</button>
        </span>
      </div>
      <div role="listbox" aria-multiselectable aria-label={label} style={{ border: '1px solid #d5dde5', borderRadius: 8, maxHeight: rows * 27, overflowY: 'auto', padding: '2px 0', opacity: disabled ? 0.55 : 1, background: '#fff' }}>
        {options.map((o) => { const on = value.includes(o); const off = disabled || (!on && full); return (
          <label key={o} role="option" aria-selected={on} aria-disabled={off} style={{ display: 'flex', gap: 7, alignItems: 'center', fontSize: 14, padding: '3px 10px', cursor: off ? 'default' : 'pointer', background: on ? '#eef4fb' : undefined, color: !on && full ? '#aab4be' : undefined }}><input type="checkbox" checked={on} disabled={off} onChange={() => put(on ? value.filter((x) => x !== o) : [...value, o])} style={{ accentColor: accent }} />{o}</label>
        ); })}
      </div>
    </div>
  );
}

/** 詳細設定の項目（現行の画面の枠ごとに、チェック・ラジオ・選択・入力を描き分ける。確認メモ #238） */
/** スピンボタン：数値を直接入力でき、▲▼で step ずつ増減する。入力欄を離れると範囲に収め、step の桁にそろえる（確認メモ #421） */
/** 印刷位置調整・余白などもこの部品を使う（確認メモ #457：自由入力と▲▼での増減。マイナスの値も入力できる） */
export function SpinField({ value, min, max, step, unit, label, disabled, onChange, width = 80, compact }: { value: string; min: number; max: number; step: number; unit?: string; label: string; disabled?: boolean; onChange: (v: string) => void; /** 入力欄の幅 */ width?: number; /** 範囲の表示を省き、入力欄のヒントにする（横に並べる欄。確認メモ #460） */ compact?: boolean }) {
  const digits = (String(step).split('.')[1] ?? '').length;
  const fix = (n: number) => Math.min(max, Math.max(min, Math.round(n / step) * step)).toFixed(digits);
  /** 全角の数字・小数点（日本語入力のまま打った値）を半角にそろえ、数字と小数点だけ残す */
  //   マイナスを使える欄（min が 0 未満）は、先頭の「-」（全角の「－」「ー」も）を残す
  const norm = (x: string) => {
    const s = x.replace(/[０-９．]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/。/g, '.').replace(/[－ー−]/g, '-').trim();
    const neg = min < 0 && s.startsWith('-');
    return (neg ? '-' : '') + s.replace(/[^0-9.]/g, '');
  };
  const num = parseFloat(norm(value));
  const bump = (d: number) => onChange(fix((isNaN(num) ? min : num) + d * step));
  const arrow = (off: boolean): CSSProperties => ({ width: 28, height: 16, padding: 0, border: '1px solid #cfd8e0', background: off ? '#f6f8fa' : '#fff', color: off ? '#c3ccd5' : '#3d4a56', fontSize: 9, lineHeight: 1, cursor: off ? 'default' : 'pointer', fontFamily: 'inherit' });
  const upOff = !!disabled || num >= max;
  const downOff = !!disabled || num <= min;
  return (
    <div data-spin style={{ display: 'flex', alignItems: 'center', gap: 6, opacity: disabled ? 0.55 : 1 }}>
      <input className="field-input" role="spinbutton" aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={isNaN(num) ? undefined : num} inputMode="decimal" value={value} disabled={disabled}
        // 日本語入力の変換中は打った文字をそのまま見せ、確定したら半角の数字にそろえる
        onChange={(e) => onChange((e.nativeEvent as InputEvent).isComposing ? e.target.value : norm(e.target.value))}
        onCompositionEnd={(e) => onChange(norm(e.currentTarget.value))}
        onBlur={() => onChange(isNaN(num) ? fix(min) : fix(num))}
        onKeyDown={(e) => { if (e.key === 'ArrowUp') { e.preventDefault(); bump(1); } else if (e.key === 'ArrowDown') { e.preventDefault(); bump(-1); } }}
        title={compact ? `${min.toFixed(digits)}〜${max.toFixed(digits)}${unit ?? ''}` : undefined}
        style={{ ...input, padding: '6px 8px', width, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }} />
      <span style={{ display: 'grid', gap: 2 }}>
        <button type="button" tabIndex={-1} aria-label={`${label}を ${step} 増やす`} disabled={upOff} title={!disabled && num >= max ? `上限の ${max.toFixed(digits)} です` : undefined} onClick={() => bump(1)} style={{ ...arrow(upOff), borderRadius: '4px 4px 0 0' }}>▲</button>
        <button type="button" tabIndex={-1} aria-label={`${label}を ${step} 減らす`} disabled={downOff} title={!disabled && num <= min ? `下限の ${min.toFixed(digits)} です` : undefined} onClick={() => bump(-1)} style={{ ...arrow(downOff), borderRadius: '0 0 4px 4px' }}>▼</button>
      </span>
      {unit && <span style={{ fontSize: 14, color: '#5b6773' }}>{unit}</span>}
      {!compact && <span style={{ fontSize: 12, color: '#8290a0' }}>{min.toFixed(digits)}〜{max.toFixed(digits)}</span>}
    </div>
  );
}

/** 数値で持つ値（offsetX など）をスピンボタンで編集する。入力中の文字（「-」だけ等）はこの中で持ち、数値になったら渡す */
function PosSpin({ value, label, onCommit }: { value: string; label: string; onCommit: (v: string) => void }) {
  const [t, setT] = useState(value);
  useEffect(() => { if (parseFloat(t) !== parseFloat(value)) setT(value); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return <SpinField value={t} {...MM_SPIN} width={64} label={label} onChange={(x) => { setT(x); if (!isNaN(parseFloat(x))) onCommit(x); }} />;
}

export function DetailSections({ sections, values, onChange, accent, labelOf, optionsOf, buttons, lead }: { /** 選択肢を画面で決める項目（区分の一覧など） */ optionsOf?: (it: DetailItem) => string[] | undefined; sections: DetailSection[]; values: Record<string, DetailValue>; onChange: (k: string, v: DetailValue) => void; accent: string; /** 起動中の区分などで文言を変える項目 */ labelOf?: (it: DetailItem) => string; /** 項目の右のボタン（「捺印欄を印刷する」の［捺印欄］など。確認メモ #310・#336・#341） */ buttons?: Record<string, DetailButton>; /** 「印刷項目」の枠の先頭に置くもの（0データを表示しない。確認メモ #335） */ lead?: ReactNode }) {
  const uid = useId();
  const label = (it: DetailItem) => labelOf?.(it) ?? it.label;
  const head = (it: DetailItem, dis?: boolean) => <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: dis ? '#b4bfca' : '#8290a0' }}>{label(it)}</span>;
  const byKey = new Map(sections.flatMap((sec) => sec.items.map((it): [string, DetailItem] => [it.k, it])));
  // 押せない項目の値は、ほかの項目の条件では「OFF」として扱う（例：科目欄を変えたあとの 特摘行の資金科目名）
  //   A4白紙と A5白紙のような「お互いに押せなくなる」組（not）は、たどると循環するので値をそのまま使う
  const eff = (k: string): DetailValue | undefined => { const c = byKey.get(k); return c?.when && !c.when.not && off(c) ? undefined : values[k]; };
  function off(it: DetailItem): boolean {
    if (it.when?.or) return ![it.when, ...it.when.or].some((c) => eff(c.k) === c.v);
    return !!it.when && (it.when.not ? (typeof it.when.v === 'boolean' ? !!eff(it.when.k) === it.when.v : eff(it.when.k) === it.when.v) :eff(it.when.k) !== it.when.v);
  }
  return (
    <div data-detail-sections style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 10, alignItems: 'start' }}>
      {sections.map((sec) => {
        // 項目の多い枠（元帳の印刷項目など）は横幅いっぱいに広げ、項目を複数列に並べる
        const wide = sec.items.length > 8;
        /** 短い入力欄だけの枠（余白の上・下・左・右など）は横に並べる */
        const row = sec.items.length > 1 && sec.items.every((it) => (it.t === 'text' && (it.width ?? 999) <= 80) || (it.t === 'spin' && !!it.compact));
        /** depth：同じ欄の親の項目からの段数（付随する項目だけ字下げする。確認メモ #381／#382） */
        const renderIt = (it: DetailItem, depth = 0) => {
              const v = values[it.k];
              const dis = off(it);
              // 枠の見出しと同じ名前、または枠に選択が1つだけで見出しに含まれる名前の小見出しは出さない（確認メモ #312・#313・#315・#321・#326・#344）
              const dup = label(it) === sec.title || (sec.title.includes(label(it)) && sec.items.filter((x) => x.t !== 'check').length === 1);
              if (it.t === 'check') {
                const xb = buttons?.[it.k];
                return (
                <div key={it.k} data-detail-item={it.k} data-type="check" style={{ display: 'flex', alignItems: 'flex-start', gap: 8, flexWrap: 'wrap', paddingLeft: depth * 20 }}>
                  <label style={{ flex: 1, minWidth: 0, display: 'flex', gap: 7, alignItems: 'flex-start', fontSize: 14, cursor: dis ? 'default' : 'pointer', lineHeight: 1.5, color: dis ? '#9aa5b1' : undefined }}>
                    <input type="checkbox" checked={!!v} disabled={dis} onChange={() => onChange(it.k, !v)} style={{ marginTop: 4, accentColor: accent }} /><span style={{ flex: 1 }}>{label(it)}{xb && v && xb.note && <span data-button-note={it.k} style={{ display: 'block', fontSize: 12, color: '#8290a0' }}>{xb.note}</span>}</span>
                  </label>
                  {xb && <button type="button" data-open-button={it.k} disabled={(!v && !xb.always) || dis || xb.disabled} onClick={xb.onClick} title={v ? xb.title : `「${label(it)}」を選ぶと使えます`} style={{ ...btn(v ? accent : '#9aa5b1', false, true), opacity: v ? 1 : 0.55, cursor: v ? 'pointer' : 'default', whiteSpace: 'nowrap' }}>{xb.label}</button>}
                </div>
                );
              }
              if (it.t === 'radio') return (
                <div key={it.k} role="radiogroup" aria-label={label(it)} aria-disabled={dis || undefined} data-detail-item={it.k} data-type="radio" style={{ display: dup ? 'block' : 'grid', gap: 3 }}>
                  {!dup && head(it, dis)}
                  <div style={{ display: 'flex', gap: '2px 14px', flexWrap: 'wrap' }}>{it.options.map((o) => <label key={o} style={{ display: 'flex', gap: 5, alignItems: 'center', fontSize: 14, cursor: dis ? 'default' : 'pointer', whiteSpace: 'nowrap', color: dis ? '#9aa5b1' : undefined }}><input type="radio" name={uid + it.k} checked={v === o} disabled={dis} onChange={() => onChange(it.k, o)} style={{ accentColor: accent }} />{o}</label>)}</div>
                  {buttons?.[it.k] && (() => { const b = buttons[it.k]; return (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'flex-end', marginTop: 4 }}>
                      {b.note && <span data-button-note={it.k} style={{ fontSize: 12, color: '#8290a0' }}>{b.note}</span>}
                      <button type="button" data-open-button={it.k} onClick={b.onClick} title={b.title} style={{ ...btn(accent, false, true), whiteSpace: 'nowrap' }}>{b.label}</button>
                    </div>
                  ); })()}
                </div>
              );
              if (it.t === 'list') return (
                <div key={it.k} data-detail-item={it.k} data-type="list">
                  <PickList label={dup ? undefined : label(it)} options={it.options} value={String(v ?? '').split(LIST_SEP).filter(Boolean)} onChange={(x) => onChange(it.k, x.join(LIST_SEP))} rows={it.rows} disabled={dis} accent={accent} max={it.max} />
                </div>
              );
              if (it.t === 'font') return (
                <div key={it.k} data-detail-item={it.k} data-type="font" style={{ display: 'grid', gridTemplateColumns: '64px minmax(0,1fr) 72px auto', alignItems: 'center', gap: 6, fontSize: 14, opacity: dis ? 0.55 : 1 }}>
                  <span style={{ color: '#5b6773', fontWeight: 700 }}>{label(it)}</span>
                  <select className="field-input" aria-label={`${label(it)}のフォント`} value={String(v ?? it.def)} disabled={dis} onChange={(e) => onChange(it.k, e.target.value)} style={{ ...input, padding: '6px 8px', minWidth: 0 }}>{it.fonts.map((o) => <option key={o}>{o}</option>)}</select>
                  <select className="field-input" aria-label={`${label(it)}の文字サイズ`} value={String(values[it.k + 'Size'] ?? it.size)} disabled={dis} onChange={(e) => onChange(it.k + 'Size', e.target.value)} style={{ ...input, padding: '6px 8px', textAlign: 'right' }}>{it.sizes.map((o) => <option key={o}>{o}</option>)}</select>
                  <span style={{ fontSize: 12, color: '#8290a0' }}>pt</span>
                </div>
              );
              if (it.t === 'spin') return (
                <div key={it.k} data-detail-item={it.k} data-type="spin" style={{ display: 'grid', gap: 3 }}>
                  {!dup && head(it, dis)}
                  <SpinField value={String(v ?? '')} min={it.min} max={it.max} step={it.step} unit={it.unit} label={label(it)} disabled={dis} onChange={(x) => onChange(it.k, x)} compact={it.compact} width={it.compact ? 64 : 80} />
                </div>
              );
              if (it.t === 'select') return (
                <label key={it.k} data-detail-item={it.k} data-type="select" style={{ display: 'grid', gap: 3 }}>
                  {!dup && head(it, dis)}
                  <select value={String(v ?? '')} disabled={dis} onChange={(e) => onChange(it.k, e.target.value)} style={{ ...input, padding: '6px 8px', opacity: dis ? 0.55 : 1 }}>{(optionsOf?.(it) ?? it.options).map((o) => <option key={o}>{o}</option>)}</select>
                </label>
              );
              return (
                <label key={it.k} data-detail-item={it.k} data-type="text" style={{ display: 'grid', gap: 3 }}>
                  {!dup && head(it, dis)}
                  <input className="field-input" value={String(v ?? '')} disabled={dis} placeholder={it.placeholder} maxLength={it.max} onChange={(e) => onChange(it.k, e.target.value)} style={{ ...input, padding: '6px 8px', width: it.width ?? '100%', maxWidth: '100%', opacity: dis ? 0.55 : 1 }} />
                </label>
              );
        };
        return (
        <fieldset key={sec.title} data-detail-section={sec.title} style={{ border: '1px solid #e2e8ee', borderRadius: 10, padding: '4px 12px 12px', margin: 0, minWidth: 0, background: '#fff', gridColumn: wide ? '1 / -1' : undefined }}>
          <legend style={{ fontSize: 12, fontWeight: 800, color: '#5b6773', padding: '0 6px', letterSpacing: '.04em' }}>{sec.title}</legend>
          {lead && sec === sections.find((x) => x.title === '印刷項目') && <div data-detail-lead style={{ marginBottom: 9, paddingBottom: 9, borderBottom: '1px solid #eef2f6' }}>{lead}</div>}
          {/* 枠の見出しと同じ名前の小見出しは出さない（重複のため。確認メモ #312・#313） */}
          <div style={{ display: 'grid', gap: wide ? '7px 16px' : 9, gridTemplateColumns: wide ? 'repeat(auto-fill, minmax(260px, 1fr))' : row ? `repeat(${sec.items.length}, minmax(0, 1fr))` : undefined }}>
            {/* 付随する項目（親の項目を選んだときだけ使える項目）は、親と同じ欄に縦に並べる。横の列に回り込んで別の項目に付随して見えないようにする（確認メモ #378） */}
            {sec.items.reduce<DetailItem[][]>((cells, it) => { const last = cells[cells.length - 1]; if (last && it.when && !it.when.not && last.some((x) => x.k === it.when!.k)) last.push(it); else cells.push([it]); return cells; }, []).map((cell) => cell.length === 1 ? renderIt(cell[0]) : <div key={`g-${cell[0].k}`} data-detail-group={cell[0].k} style={{ display: 'grid', gap: wide ? 7 : 9, alignContent: 'start' }}>{cell.map((it) => { let d = 0; for (let c: DetailItem | undefined = it; c?.when && !c.when.not; c = cell.find((x) => x.k === c!.when!.k)) d++; return renderIt(it, Math.min(d, cell.indexOf(it))); })}</div>)}
          </div>
        </fieldset>
        );
      })}
    </div>
  );
}

export interface PrintFlowProps {
  report: ReportDef;
  accent: string;
  /** 画面の実データ（省略時は帳票ごとのサンプル表） */
  data?: TableData;
  onPreview: (title: string, opts: { from: string; to: string; output: string; hideZero?: boolean }) => void;
  /** キャンセル／出力完了で閉じる（画面内パネルでは省略可） */
  onClose?: () => void;
  /** 詳細設定の横に置くタブ（別紙の［設定・編集］。確認メモ #503） */
  extraTab?: ExtraTab;
  /** 開いているタブを親が持つとき */
  tab?: string;
  onTab?: (tab: string) => void;
}

export function PrintFlow({ report, accent, data, onPreview, onClose, extraTab, tab, onTab }: PrintFlowProps) {
  const s = useSession();
  const uidFmt = useId();
  const toast = useToast();
  const analysisRows = useAnalysisRows();
  const fy = eraYear(s.fiscalYear);
  const [p, setP] = useState<FlowPrefs>(() => PREFS.get(report.id) ?? defaultPrefs(report, fy, s.print));
  const [exp, setExp] = useState<ExportSpec | null>(null);
  const [unit, setUnit] = useState(() => remarkUnitOf(s));
  const [stampEdit, setStampEdit] = useState<string[] | null>(null);
  const [dlg, setDlg] = useState<'' | 'fmt' | 'inner' | 'areas' | 'remarks' | 'disp'>('');
  const [footEdit, setFootEdit] = useState<string | null>(null);
  // 0データを表示しない は「印刷項目」の枠の先頭に置く（確認メモ #335）。仕訳日記帳・伝票は出さない（noZero。確認メモ #337）
  const zeroInItems = !report.noZero && report.detail.some((sec) => sec.title === '印刷項目');
  const zeroToggle = (
    <label data-detail-item="zeroHide" data-type="check" style={{ display: 'flex', gap: 7, alignItems: 'flex-start', fontSize: 14, cursor: 'pointer', lineHeight: 1.5 }}>
      <input type="checkbox" checked={p.zeroHide} onChange={() => set({ zeroHide: !p.zeroHide })} style={{ marginTop: 4, accentColor: accent }} />
      <span style={{ flex: 1 }}>0データを表示しない</span>
    </label>
  );
  const STAMP_MAX = stampMaxOf(report);
  const stamps = p.stamps ?? (report.common && !report.ownInit ? [...s.print.stamps, '', '', '', ''].slice(0, STAMP_MAX) : stampDefault(report));
  /** 印刷書式（詳細設定の下のボタン。確認メモ #314・#339・#342） */
  const fmtSpec = formatSpecOf(report);
  const fmt = p.fmt ?? (fmtSpec ? stdFormat(fmtSpec) : null);
  const hasItem = (k: string) => report.detail.some((sec) => sec.items.some((it) => it.k === k));
  /** 予算内訳表：［内訳表の印刷書式］（方式の選択はなくしたので、いつでも使える。確認メモ #345／#380） */
  const hasInner = report.cat === '予算' && hasItem('pickArea');
  /** 決算書・準決算書の内訳表：［内訳書の印刷書式］（いつでも使える。確認メモ #354） */
  const closingInner = (fixedStart(report) || !!report.innerBtn) && report.detail.some((sec) => sec.title === '内訳表');
  /** 内訳書の印刷書式の標準（就労支援・授産の明細書は印刷幅が違う） */
  const innerStd: InnerPrintFormat = report.innerWidths ? { ...STD_INNER_PRINT, widths: [...report.innerWidths] } : STD_INNER_PRINT;
  /** 科目別消費税区分別集計表：チェックした科目の数 */
  const picked = (v?: Record<string, boolean>) => Object.values(v ?? {}).filter(Boolean).length;
  const noAcct = !!report.acctPick && picked(p.acctSel) + picked(p.fundSel) === 0;
  /** 経年推移グラフ：グラフにする科目（未設定のときは各部の最上位の科目） */
  const graphSel: Record<string, boolean> = p.graphSel ?? Object.fromEntries(GRAPH_PARTS.flatMap(({ key }) => GRAPH_TREES[key].map((r, i): [string, boolean] => [`${key}:${i}`, r.level === 0])));
  const innerOn = closingInner || hasInner;
  /** 予算書：［摘要］。「所属区分の摘要を使用する」のときは押せない（確認メモ #343・#348） */
  const hasRemarks = hasItem('ownRemark') || !!report.remarkBtn;
  /** 準決算書（C別紙6）は［備考］（確認メモ #364）、予算書は［摘要］ */
  const remarkLabel = report.remarkBtn ?? '摘要';
  const fixStart = fixedStart(report);
  const serviceNames = flattenDivisions(s.tree).filter((x) => x.node.kind === 'サービス区分').map((x) => divisionLabel(x.node));
  useEffect(() => { PREFS.set(report.id, p); }, [report.id, p]);
  const set = (patch: Partial<FlowPrefs>) => setP((x) => ({ ...x, ...patch }));
  const pr = s.print;
  const setCommon = (patch: Partial<PrintCommon>) => setSession({ print: { ...pr, ...patch } });
  const kind = startKindOf(s);
  // 入力区分で開いたときは「伝票入力区分名を印刷する」（確認メモ #309）
  //   予算は「区分名を印刷する」（確認メモ #340）
  const optionsOf = (it: DetailItem) => (it.k === 'ownDiv' ? ['（選択してください）', ...serviceNames] : undefined);
  const labelOf = (it: DetailItem) => (it.k !== 'mergeName' || kind !== '入力区分' ? it.label : report.cat === '仕訳日記帳' || report.cat === '元帳' ? '伝票入力区分名を印刷する' : report.cat === '予算' ? '区分名を印刷する' : it.label);
  const myUnit = remarkUnitOf(s);
  const destKind = kindOfOut(p.output);
  const onCount = itemsOf(report).filter((it) => it.t === 'check' && p.detail[it.k]).length;
  // 決算書 共通印刷設定との差（共通印刷設定＝有 の帳票のみ）
  const cv = report.common ? commonValues(report, pr) : {};
  const diff = report.common ? Object.keys(cv).filter((k) => p.detail[k] !== cv[k]).length + (p.zeroHide !== !!pr.items.zero ? 1 : 0) : 0;
  const applyCommon = () => {
    set({ detail: { ...p.detail, ...cv }, zeroHide: !!pr.items.zero });
    toast.show(diff ? `決算書 共通印刷設定の内容を反映しました（${diff} 項目を変更）` : '決算書 共通印刷設定と同じ内容です（変更はありません）');
  };

  // 月タブ：1か月・全月・範囲（ドラッグ／Shift＋クリック）。期間の入力欄にも反映する
  const md = (d: string) => { const [m, dd] = d.split('/'); return `令和${monthYear(fy, m)}年${m}月${dd}日`; };
  const ALL = FISCAL_MONTHS.filter((m) => m !== '決');
  const selectMonth = (m: MonthFilter) => setP((x) => {
    // 決算書・準決算書：4月から押した月まで（確認メモ #352）
    if (fixStart) {
      if (m == null) return { ...x, mCur: null, mRange: null, months: [...ALL], from: monthStart(fy, ALL[0]), to: monthEnd(fy, ALL[ALL.length - 1]) };
      const r = { from: '4/1', to: `${m}/${lastDayOf(m)}` };
      return { ...x, mCur: m, mRange: r, months: monthsIn(r), from: monthStart(fy, '4'), to: monthEnd(fy, m) };
    }
    if (x.mRange) return { ...x, mCur: m };
    if (m == null) return { ...x, mCur: null, months: [...ALL], from: monthStart(fy, ALL[0]), to: monthEnd(fy, ALL[ALL.length - 1]) };
    return { ...x, mCur: m, months: [m], from: monthStart(fy, m), to: monthEnd(fy, m) };
  });
  const selectRange = (r: Period | null) => setP((x) => (r ? { ...x, mRange: r, months: monthsIn(r), from: md(r.from), to: md(r.to) } : { ...x, mRange: null }));
  const curMonth: MonthFilter = p.mCur !== undefined ? p.mCur : p.months.length === 1 ? p.months[0] : null;
  /** 補正予算書で年度・第〇次を印字しないときは、ヘッダーのタイトル欄を使い、タイトル（印刷様式）は押せない（確認メモ #455） */
  const altOn = report.budget === '補正' && usesAltTitle(p.detail);
  const table = (): TableData => { const base = data ?? (report.setupTab === 'subPick' ? subPickTable(report.id.slice(3)) : sampleReportData(report.name)); return p.zeroHide ? dropZeroRows(base).data : base; };
  const preview = () => noAcct ? toast.show('印刷する科目にチェックを付けてください') : onPreview(report.name, { from: p.from, to: p.to, output: OUTPUTS[1], hideZero: p.zeroHide });
  const run = () => {
    if (noAcct) { toast.show('印刷する科目にチェックを付けてください'); return; }
    const kindOut = outputKind(p.output) ?? 'print';
    const spec: ExportSpec = { kind: kindOut, title: (altOn ? String(p.detail[ALT_TITLE] ?? '') : p.title).trim() || report.name, meta: `${p.from}〜${p.to}　${s.division}${report.scope && p.scope === '科目指定' ? '　科目指定' : ''}`, ...table() };
    if (kindOut === 'print') { toast.show(runExport(spec)); onClose?.(); return; }
    // ファイル出力は【名前を付けて保存】を経由する
    setExp(spec);
  };

  const radio = (on: boolean): CSSProperties => ({ display: 'flex', gap: 6, alignItems: 'center', padding: '5px 8px', borderRadius: 8, background: on ? '#eef2f6' : 'transparent', fontSize: 14, cursor: 'pointer' });

  return (
    // 画面の中に置くので、下に固定するボタンはプロトタイプの確認バーの上に出す
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <ToastView msg={toast.msg} />
      <PrintSteps
        accent={accent}
        detailSummary={`印刷項目 ${onCount} 件${report.common ? (diff ? `／共通と異なる ${diff} 項目` : '／共通の設定どおり') : ''}`}
        dest={destKind}
        dests={report.outs}
        onDest={(k) => set({ output: OUT_OF[k] })}
        onPreview={preview}
        onRun={run}
        onClose={onClose}
        extraTab={report.setupTab === 'shushiBunseki' ? { label: '設定・編集', summary: analysisRows.length + ' 行', node: <ShushiBunsekiSetup accent={accent} toast={toast.show} /> }
          // 内訳グラフはページごとの印刷内容（確認メモ #497・#499）。1ページのグラフ数は財務分析内訳グラフが 9、推移内訳グラフは詳細設定のグラフ数
          // 補助簿（黄色）は明細にする伝票を選ぶ（確認メモ #526）
          : report.setupTab === 'subPick' ? { label: '設定・編集', summary: subPickCount(report.id.slice(3)) + ' 件', node: <SubLedgerPick name={report.id.slice(3)} accent={accent} toast={toast.show} /> }
          : report.setupTab === 'innerGraph' ? { label: '設定・編集', node: <InnerGraphSetup kind={report.name as InnerGraphKind} perPage={report.name === '財務分析内訳グラフ' ? 9 : Number(p.detail.graphs ?? 8) || 8} accent={accent} toast={toast.show} /> }
          : extraTab}
        tab={tab}
        onTab={onTab}
        // 基本条件は出力先と同じ画面に置く（確認事項「「帳票の印刷」画面の構成について」）
        basic={<ScopeBlock title="基本条件">
            <div data-print-basic style={{ display: 'grid', gap: 14 }}>
            <div>
              <span style={lbl}>{report.annual ? '期間（年次の帳票のため、会計年度の期首〜期末）' : fixStart ? <>期間（最初の月は 4月で固定） <HelpTip text="月のボタンで最後の月を選びます" /></> : <>期間 <HelpTip text={['月のボタンで1か月を選びます', 'ドラッグか Shift＋クリックで月の範囲を選びます', '「全月」で年度全体を選びます']} /></>}</span>
              {!report.annual && <div data-print-months style={{ marginBottom: 8 }}><FiscalMonthTabs current={curMonth} accent={accent} onSelect={selectMonth} withAll range={p.mRange ?? null} onRange={fixStart ? undefined : selectRange} pickRange={false} /></div>}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}><input className="field-input" value={p.from} readOnly={fixStart} title={fixStart ? '最初の月は 4月で固定です' : undefined} onChange={(e) => set({ from: e.target.value })} style={{ ...input, width: 170, ...(fixStart ? { background: '#f3f6f9', color: '#5b6773' } : {}) }} aria-label="開始日" /><span>〜</span><input className="field-input" value={p.to} onChange={(e) => set({ to: e.target.value })} style={{ ...input, width: 170 }} aria-label="終了日" /><span style={{ fontSize: 12, color: '#8290a0' }}>会計年度：{s.fiscalYear}</span></div>
            </div>
            <div>
              <span style={lbl}>区分</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 14 }}>
                <b>{s.division}</b><span style={{ fontSize: 12, fontWeight: 700, padding: '2px 8px', borderRadius: 8, background: '#eef2f6', color: '#3d4a56' }}>{kind}で起動中</span>
                {kind !== '入力区分' && <span style={{ display: 'flex', gap: 4 }}>{['起動中の区分', '構成する区分ごと'].map((o) => <label key={o} style={radio(p.target === o)}><input type="radio" checked={p.target === o} onChange={() => set({ target: o })} />{o === '起動中の区分' ? '合計で印刷' : '構成する区分ごとに印刷'}</label>)}</span>}
              </div>
              <div style={{ fontSize: 12, color: '#8290a0', marginTop: 4 }}>印刷する区分を変える場合は、画面上部の区分の切替で区分を選び直します。</div>
            </div>
            {/* 科目別消費税区分別集計表：勘定科目・資金科目の一覧を並べて表示し、印刷する科目にチェックを付ける（現行どおり。確認メモ #366） */}
            {report.acctPick && (
              <div data-acct-pick>
                <span style={lbl}>印刷する科目</span>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 10 }}>
                  {([['勘定科目', 'acctSel', ACCOUNTS.flatMap((g) => g.items)], ['資金科目', 'fundSel', FUND_GROUPS.flatMap((g) => g.items)]] as const).map(([title, key, names]) => {
                    const v = p[key] ?? {};
                    const n = names.filter((a) => v[a]).length;
                    const put = (x: Record<string, boolean>) => set(key === 'acctSel' ? { acctSel: x } : { fundSel: x });
                    return (
                      <div key={key} data-acct-list={title} style={{ border: '1px solid #e2e8ee', borderRadius: 10, overflow: 'hidden' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px', background: '#f6f8fa', borderBottom: '1px solid #eef2f5' }}>
                          <b style={{ fontSize: 14 }}>{title}</b>
                          <span style={{ fontSize: 12, color: '#8290a0' }}>{n} / {names.length} 件</span>
                          <span style={{ marginLeft: 'auto', display: 'flex', gap: 4 }}>
                            <button type="button" data-acct-all-on onClick={() => put(Object.fromEntries(names.map((a) => [a, true])))} style={btn('#5b6773', false, true)}>全てON</button>
                            <button type="button" data-acct-all-off onClick={() => put({})} style={btn('#5b6773', false, true)}>全てOFF</button>
                          </span>
                        </div>
                        <div style={{ maxHeight: 190, overflowY: 'auto', padding: '4px 10px' }}>
                          {names.map((a) => <label key={a} style={{ display: 'flex', gap: 7, alignItems: 'center', fontSize: 14, padding: '3px 0', cursor: 'pointer' }}><input type="checkbox" checked={!!v[a]} onChange={() => put({ ...v, [a]: !v[a] })} style={{ accentColor: accent }} />{a}</label>)}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div style={{ fontSize: 12, color: noAcct ? '#b03a2e' : '#8290a0', marginTop: 4 }}>{noAcct ? '印刷する科目にチェックを付けてください。' : ''}科目の選択は、他の伝票入力区分と共有しています。</div>
              </div>
            )}
            {/* 取引先内訳表：印刷科目のリストボックス（確認メモ #413） */}
            {report.basicList && (
              <div data-basic-list={report.basicList.k} style={{ maxWidth: 420 }}>
                <span style={lbl}>{report.basicList.label}</span>
                <PickList options={report.basicList.options} value={p.basicSel ?? report.basicList.def ?? []} onChange={(x) => set({ basicSel: x })} accent={accent} />
                {!(p.basicSel ?? report.basicList.def ?? []).length && <div style={{ fontSize: 12, color: '#b03a2e', marginTop: 4 }}>印刷する科目にチェックを付けてください。</div>}
              </div>
            )}
            {/* 経年推移グラフ：資産・負債・事業・資金のリストボックスで、グラフにする科目を選ぶ（現行どおり。確認メモ #406） */}
            {report.graphPick && (
              <div data-graph-pick>
                <span style={lbl}>グラフにする科目</span>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
                  {GRAPH_PARTS.map(({ key }) => {
                    const rows = GRAPH_TREES[key].map((r, i) => ({ ...r, id: `${key}:${i}` }));
                    const n = rows.filter((r) => graphSel[r.id]).length;
                    const put = (on: boolean) => set({ graphSel: { ...graphSel, ...Object.fromEntries(rows.map((r) => [r.id, on])) } });
                    return (
                      <div key={key} data-graph-list={key} style={{ border: '1px solid #e2e8ee', borderRadius: 10, overflow: 'hidden', minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px', background: '#f6f8fa', borderBottom: '1px solid #eef2f5' }}>
                          <b style={{ fontSize: 14 }}>{key}</b>
                          <span style={{ fontSize: 12, color: '#8290a0' }}>{n} / {rows.length} 件</span>
                          <span style={{ marginLeft: 'auto', display: 'flex', gap: 4 }}>
                            <button type="button" onClick={() => put(true)} style={btn('#5b6773', false, true)}>全てON</button>
                            <button type="button" onClick={() => put(false)} style={btn('#5b6773', false, true)}>全てOFF</button>
                          </span>
                        </div>
                        <div role="listbox" aria-multiselectable aria-label={key} style={{ maxHeight: 190, overflowY: 'auto', padding: '4px 10px' }}>
                          {rows.map((r) => <label key={r.id} role="option" aria-selected={!!graphSel[r.id]} style={{ display: 'flex', gap: 7, alignItems: 'center', fontSize: 14, padding: '3px 0', paddingLeft: r.level * 14, cursor: 'pointer', fontWeight: r.level === 0 ? 700 : 400, whiteSpace: 'nowrap' }}><input type="checkbox" checked={!!graphSel[r.id]} onChange={() => set({ graphSel: { ...graphSel, [r.id]: !graphSel[r.id] } })} style={{ accentColor: accent }} /><span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.name}</span></label>)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            {(report.cat === '仕訳日記帳' || report.cat === '元帳') && (
              <div>
                <span style={lbl}>チェック・付箋で絞り込む（選ばなければ全件）</span>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: 14 }}>
                  <label style={{ display: 'flex', gap: 5, alignItems: 'center' }}><input type="checkbox" checked={p.checks.check} onChange={() => set({ checks: { ...p.checks, check: !p.checks.check } })} />チェック</label>
                  {([['red', '赤', '#c0392b'], ['blue', '青', '#2c5f9e'], ['yellow', '黄', '#b7791f'], ['green', '緑', '#1f7a52']] as const).map(([k, l, c]) => <label key={k} style={{ display: 'flex', gap: 5, alignItems: 'center', color: c }}><input type="checkbox" checked={p.checks[k]} onChange={() => set({ checks: { ...p.checks, [k]: !p.checks[k] } })} />付箋 {fusenLabel(l)}</label>)}
                </div>
              </div>
            )}
            {report.scope && (() => {
              // 科目の範囲：他画面と同じ科目検索（コード・名称・フリガナで絞り込む）。取引先元帳は「取引先の指定」（確認メモ #323・#327）
              const vend = /取引先元帳/.test(report.name);
              const pick = vend ? '取引先指定' : '科目指定';
              const on = p.scope === pick || p.scope === '科目指定';
              return (
              <div data-print-scope={vend ? 'vendor' : 'account'}><span style={lbl}>{vend ? '取引先の指定' : '科目の範囲'}</span><div style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>{['全て', pick].map((o) => <label key={o} style={radio(o === '全て' ? !on : on)}><input type="radio" checked={o === '全て' ? !on : on} onChange={() => set({ scope: o })} />{o}</label>)}
                {/* 科目の検索は「科目指定」の右に並べる（確認メモ #379） */}
                {on && <div data-scope-range style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'nowrap', marginLeft: 8, fontSize: 14 }}>
                  <TargetCombo id={uidFmt + 'scopeFrom'} kind={vend ? 'vendor' : 'account'} value={p.scopeFrom ?? ''} onChange={(v) => set({ scopeFrom: v })} accent={accent} placeholder={vend ? '開始の取引先（コード・名称）' : '開始科目（コード・科目名）'} width={250} hint={false} />
                  <span>〜</span>
                  <TargetCombo id={uidFmt + 'scopeTo'} kind={vend ? 'vendor' : 'account'} value={p.scopeTo ?? ''} onChange={(v) => set({ scopeTo: v })} accent={accent} placeholder={vend ? '終了の取引先（コード・名称）' : '終了科目（コード・科目名）'} width={250} hint={false} />
                  <HelpTip text={[vend ? 'コード・名称で検索し、候補から選びます' : 'コード・科目名・フリガナで検索し、候補から選びます', `ほかの画面の${vend ? '取引先' : '科目'}検索と同じ操作です`]} />
                </div>}</div>
              </div>
              );
            })()}
            {report.range && (
              <div><span style={lbl}>範囲指定の種類</span><div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>{(report.rangeSumOnly ? ['範囲指定の合計を印刷'] : ['範囲指定の合計を印刷', '範囲指定の月を連続で印刷']).map((o) => <label key={o} style={radio(p.range === o)}><input type="radio" checked={p.range === o} onChange={() => set({ range: o })} />{o}</label>)}</div></div>
            )}
            {/* 印字する年月日：予算書のほか、予算内訳表にも置く（確認メモ #347） */}
            {(report.budget === '通常' || (report.cat === '予算' && report.rangeSumOnly)) && (
              <div data-budget-date><span style={lbl}>印字する年月日（何も入力しなくても印刷されます。入力した値をそのまま印字します）</span><div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', fontSize: 14 }}><select defaultValue="令和" aria-label="元号" style={{ ...input, width: 90 }}>{['', '明治', '大正', '昭和', '平成', '令和'].map((o) => <option key={o} value={o}>{o || '（空白）'}</option>)}</select><input className="field-input" aria-label="年" style={{ ...input, width: 60 }} />年<input className="field-input" aria-label="月" style={{ ...input, width: 60 }} />月<input className="field-input" aria-label="日" style={{ ...input, width: 60 }} />日</div></div>
            )}
            {report.budget === '補正' && (
              <div data-budget-rev><span style={lbl}>補正予算の年月</span><div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', fontSize: 14 }}>第<input className="field-input" aria-label="補正の回数" defaultValue="1" style={{ ...input, width: 60 }} />次補正　令和<input className="field-input" aria-label="年" style={{ ...input, width: 60 }} />年<input className="field-input" aria-label="月" style={{ ...input, width: 60 }} />月</div></div>
            )}
            </div>
          </ScopeBlock>}
        detail={<>
            <ScopeBlock kind="帳票個別" title="この帳票の詳細設定" right={report.openTab ? (
              // 設定の画面の該当タブへ移る（自動按分出力 → 連続定型仕訳・自動按分仕訳の登録の「自動按分出力」タブ。確認メモ #467）
              <button type="button" data-open-tab={report.openTab.tab} onClick={(e) => { e.stopPropagation(); try { sessionStorage.setItem('proto-open-tab:' + report.openTab!.screen, report.openTab!.tab); } catch { /* 開くタブは既定のまま */ } goScreen(report.openTab!.screen); }} style={{ ...btn('#5b6773', false, true), whiteSpace: 'nowrap' }}>{displayName(report.openTab.screen)}を開く</button>
            ) : report.common ? <>
              <button type="button" data-apply-common onClick={(e) => { e.stopPropagation(); applyCommon(); }} title="決算書 共通印刷設定の値を、この帳票の詳細設定に写します" style={{ ...btn(accent, true, true), whiteSpace: 'nowrap' }}>共通の印刷設定を反映</button>
              <button type="button" data-open-common onClick={(e) => { e.stopPropagation(); goScreen('共通の印刷設定'); }} title="決算書 共通印刷設定の画面を開きます" style={{ ...btn('#5b6773', false, true), whiteSpace: 'nowrap' }}>決算書 共通印刷設定を開く</button>
            </> : undefined}>
              <div style={{ display: 'grid', gap: 12 }}>
                {report.common && <div data-common-diff={diff} style={{ fontSize: 12, color: diff ? '#6b3fa0' : '#8290a0', lineHeight: 1.6 }}>{diff ? `決算書 共通印刷設定と異なる項目が ${diff} 件あります。` : '決算書 共通印刷設定と同じ内容です。'}</div>}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 }}>
                  {!report.noZero && !zeroInItems && <div style={{ display: 'grid', gap: 4, alignContent: 'start' }}>
                    <Toggle on={p.zeroHide} onChange={(v) => set({ zeroHide: v })} accent={accent} label="0データを表示しない" />
                  </div>}
                  <Field label="タイトル（印刷様式）"><input className="field-input" data-title-input value={p.title} disabled={altOn} title={altOn ? '「〇〇年度」「第〇次」を印字しないときは、ヘッダーのタイトルを使います' : undefined} onChange={(e) => set({ title: e.target.value })} style={{ ...input, opacity: altOn ? 0.55 : 1 }} /></Field>
                </div>
                {report.detail.length > 0 && <DetailSections sections={report.detail} values={p.detail} onChange={(k, v) => set({ detail: { ...p.detail, [k]: v } })} accent={accent} labelOf={labelOf} optionsOf={optionsOf} lead={zeroInItems ? zeroToggle : undefined} buttons={{
                  depth: { label: report.cat === '予算' && report.budget && !report.rangeSumOnly ? '表示科目' : '表示設定', always: true, onClick: () => setDlg('disp'), title: '科目毎の表示設定（「科目毎に指定」で印刷する科目）を開きます', note: Object.values(p.disp ?? {}).some((x) => x === false) ? `表示しない科目 ${Object.values(p.disp ?? {}).filter((x) => x === false).length} 件` : undefined },
                  pickArea: { label: '印刷区分', onClick: () => setDlg('areas'), title: '内訳表に表示する区分を選びます', note: toAreaRows(p.areas).filter((x) => x.div).length ? `${toAreaRows(p.areas).filter((x) => x.div).length} 列を指定` : '区分が未指定です' },
                  stamp: { label: '捺印欄', onClick: () => setStampEdit([...stamps]), note: stamps.filter(Boolean).join('・') || '名前が未入力です', title: '捺印欄に印刷する名前を入力します' },
                  note: { label: '脚注編集', onClick: () => setFootEdit(pr.footnotes[report.name] ?? ''), note: pr.footnotes[report.name] ? pr.footnotes[report.name].slice(0, 30) + (pr.footnotes[report.name].length > 30 ? '…' : '') : '脚注が未入力です', title: '（注）予備費の充当額等として印刷する脚注を入力します' },
                  foot: { label: '脚注編集', onClick: () => setFootEdit(pr.footnotes[report.name] ?? ''), note: pr.footnotes[report.name] ? pr.footnotes[report.name].slice(0, 30) + (pr.footnotes[report.name].length > 30 ? '…' : '') : '脚注が未入力です', title: 'この帳票の脚注を入力します' },
                }} />}
                {stampButtonOnly(report) && (
                  <div data-voucher-stamp style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <button type="button" data-open-stamp onClick={() => setStampEdit([...stamps])} style={btn('#5b6773', false, true)}>捺印欄</button>
                    <span style={{ fontSize: 12, color: '#8290a0' }}>{stamps.filter(Boolean).join('・') || '名前が未入力です'}（{STAMP_MAX} 欄）</span>
                  </div>
                )}
                {(fmtSpec || hasInner || closingInner || hasRemarks) && (
                  <div data-detail-buttons style={{ display: 'grid', gap: 6 }}>
                    {fmtSpec && fmt && <div data-journal-format style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <button type="button" data-open-journal-format onClick={() => setDlg('fmt')} style={btn('#5b6773', false, true)}>印刷書式</button>
                      <span style={{ fontSize: 12, color: '#8290a0' }}>{formatSummary(fmtSpec, fmt)}</span>
                    </div>}
                    {(hasInner || closingInner) && <div data-inner-format style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <button type="button" data-open-inner-format disabled={!innerOn} onClick={() => setDlg('inner')} title={innerOn ? undefined : '「内部取引消去対応」を選ぶと使えます'} style={{ ...btn('#5b6773', false, true), opacity: innerOn ? 1 : 0.5, cursor: innerOn ? 'pointer' : 'default' }}>{closingInner ? '内訳書の印刷書式' : '内訳表の印刷書式'}</button>
                      <span style={{ fontSize: 12, color: '#8290a0' }}>{innerOn ? (() => { const f = p.innerFmt ?? innerStd; return `${f.paper}・${f.orient}／科目名 ${f.widths[0]}mm／金額 ${f.widths[1]}mm`; })() : ''}</span>
                    </div>}
                    {hasRemarks && <div data-remarks style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <button type="button" data-open-remarks disabled={!!p.detail.ownRemark} onClick={() => setDlg('remarks')} title={p.detail.ownRemark ? '「所属区分の摘要を使用する」のときは、選んだ区分の摘要を使います' : `科目ごとの${remarkLabel}を入力します`} style={{ ...btn('#5b6773', false, true), opacity: p.detail.ownRemark ? 0.5 : 1, cursor: p.detail.ownRemark ? 'default' : 'pointer' }}>{remarkLabel}</button>
                      <span style={{ fontSize: 12, color: '#8290a0' }}>{p.detail.ownRemark ? `所属区分の摘要を使用（${p.detail.ownDiv && p.detail.ownDiv !== '（選択してください）' ? p.detail.ownDiv : '区分が未選択'}）` : Object.keys(p.remarks ?? {}).length ? `${Object.keys(p.remarks ?? {}).length} 科目に入力済み` : '未入力'}</span>
                    </div>}
                  </div>
                )}
                {usesRemark(report) && (
                  <div style={{ border: '1px solid #e2e8ee', borderRadius: 10, padding: 10, display: 'grid', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}><b style={{ fontSize: 14 }}>備考・摘要</b><span style={{ fontSize: 12, fontWeight: 800, padding: '2px 8px', borderRadius: 8, background: '#eef2f6', color: '#3d4a56' }}>単位ごとに保持</span></div>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>{REMARK_UNITS.map((u) => <button key={u} type="button" onClick={() => setUnit(u)} style={btn(unit === u ? accent : '#5b6773', unit === u, true)}>{u}{u === myUnit ? '（今回の印刷で使用）' : ''}</button>)}</div>
                    <textarea value={pr.unitRemarks[unit] ?? ''} onChange={(e) => setCommon({ unitRemarks: { ...pr.unitRemarks, [unit]: e.target.value } })} rows={3} placeholder={`${unit}の備考欄に印刷する文字`} style={{ ...input, resize: 'vertical', lineHeight: 1.7 }} />
                    {unit !== myUnit && <div style={{ fontSize: 12, color: '#8a5a00' }}>起動中の区分（{s.division}）の印刷では「{myUnit}」の備考を使います。ここで編集した内容は「{unit}」を印刷するときに使われます。</div>}
                  </div>
                )}
              </div>
            </ScopeBlock>

            {report.common && (
              <ScopeBlock kind="決算書共通" title="決算書 共通印刷設定から使う設定">
                <div data-common-summary style={{ display: 'flex', gap: '4px 16px', flexWrap: 'wrap', fontSize: 14, color: '#48565f' }}>
                  <span>行の間隔：{pr.lineGap}{pr.lineGap === '空きなし' ? '' : `（${pr.gapSize}）`}</span><span>位置調整：横 {pr.offsetX}mm／縦 {pr.offsetY}mm</span><span>印刷幅：科目 {pr.widthName}mm／金額 {pr.widthAmount}mm</span><span>フォント：{pr.fontHeader}／{pr.fontName}／{pr.fontAmount}</span><span>捺印欄の氏名：{pr.stamps.filter(Boolean).join('・') || '（なし）'}</span><span>ページ番号の開始：{pr.pageStart}</span>
                </div>
              </ScopeBlock>
            )}

            <ScopeBlock title="動作環境から引き継ぐ設定" descBelow right={<button type="button" data-open-env onClick={(e) => { e.stopPropagation(); goScreen('環境設定'); }} style={btn('#5b6773', false, true)}>{displayName('環境設定')}を開く</button>}>
              <EnvPrintSummary env={s.env} division={s.division} budget={report.cat === '予算'} />
            </ScopeBlock>
        </>}
      />
      {/* 捺印欄（現行「捺印欄」：最大4欄、1欄 全角3文字。確認メモ #310） */}
      <Modal open={!!stampEdit} onClose={() => setStampEdit(null)} width={520} title="捺印欄">
        {stampEdit && <div style={{ padding: '14px 22px 18px', display: 'grid', gap: 12 }}>
          <div style={{ fontSize: 12, color: '#8290a0' }}>最大 {STAMP_MAX} 欄、1欄は全角 {STAMP_LEN} 文字（半角 {STAMP_LEN * 2} 文字）まで。左の欄から順に印刷します。</div>
          <div data-stamp-inputs style={{ display: 'grid', gridTemplateColumns: `repeat(${STAMP_MAX}, 1fr)`, gap: 8 }}>{stampEdit.map((v, i) => <Field key={i} label={`捺印欄 ${i + 1}`}><input className="field-input" value={v} maxLength={STAMP_LEN * 2} onChange={(e) => setStampEdit(stampEdit.map((x, k) => (k === i ? clipBytes(e.target.value, STAMP_LEN * 2) : x)))} style={{ ...input, textAlign: 'center' }} /></Field>)}</div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}><button type="button" onClick={() => setStampEdit(null)} style={btn()}>キャンセル</button><button type="button" className="submit-btn" onClick={() => { set({ stamps: stampEdit.map((x) => x.trim()) }); setStampEdit(null); }} style={btn(accent, true)}>決定</button></div>
        </div>}
      </Modal>
      {/* 脚注編集（「脚注を印刷する」「脚注、注記を印刷する」の右のボタン。決算書 共通印刷設定の脚注と同じ保存先。確認メモ #336・#341） */}
      <Modal open={footEdit !== null} onClose={() => setFootEdit(null)} width={560} title={`脚注編集：${report.name}`}>
        {footEdit !== null && <div style={{ padding: '14px 22px 18px', display: 'grid', gap: 10 }}>
          <textarea data-foot-text value={footEdit} onChange={(e) => setFootEdit(e.target.value)} rows={6} placeholder="（注）予備費の充当額 ○○円 は …" style={{ ...input, resize: 'vertical', lineHeight: 1.7 }} />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}><button type="button" onClick={() => setFootEdit(null)} style={btn()}>キャンセル</button><button type="button" className="submit-btn" onClick={() => { setCommon({ footnotes: { ...pr.footnotes, [report.name]: footEdit } }); setFootEdit(null); toast.show('脚注を保存しました'); }} style={btn(accent, true)}>保存</button></div>
        </div>}
      </Modal>
      {dlg === 'fmt' && fmtSpec && fmt && <FormatDialog spec={fmtSpec} value={fmt} accent={accent} onCancel={() => setDlg('')} onOk={(f) => { set({ fmt: f }); setDlg(''); }} />}
      {dlg === 'inner' && <InnerFormatDialog value={p.innerFmt ?? innerStd} std={innerStd} accent={accent} onCancel={() => setDlg('')} onOk={(f) => { set({ innerFmt: f }); setDlg(''); }} />}
      {dlg === 'areas' && <AreaPickDialog value={p.areas ?? []} divisions={serviceNames} perPage={Number(p.detail.perPage) || 5} accent={accent} onCancel={() => setDlg('')} onOk={(v) => { set({ areas: v }); setDlg(''); }} />}
      {dlg === 'remarks' && <RemarkDialog title={`${remarkLabel}：${report.name}`} column={remarkLabel === '摘要' ? '備考' : remarkLabel} value={p.remarks ?? {}} accent={accent} onCancel={() => setDlg('')} onOk={(v) => { set({ remarks: v }); setDlg(''); }} />}
      {dlg === 'disp' && <DisplaySettingDialog value={p.disp ?? {}} accent={accent} onCancel={() => setDlg('')} onOk={(v) => { set({ disp: v }); setDlg(''); }} />}
      {/* 【名前を付けて保存】は印刷の流れの上に重ねる（DOM 上で後に置く） */}
      <ExportDialog spec={exp} onClose={() => { setExp(null); onClose?.(); }} accent={accent} />
    </div>
  );
}

/** 帳票の印字。動作環境にあった印刷関連の項目を、印刷の詳細設定と共通の印刷設定に集約（依頼書 5.5.1）。帳票色（カラー帳票・罫線の色・網掛け色）は環境設定に置く（確認メモ #376） */
export function ReportStyleSettings({ accent, compact }: { accent: string; compact?: boolean }) {
  const s = useSession();
  const e = s.env;
  const set = (patch: Partial<EnvSettings>) => setSession({ env: { ...e, ...patch } });
  return (
    <div data-report-style style={{ display: 'grid', gap: compact ? 8 : 10 }}>
      <Toggle on={e.printSpeed} onChange={(v) => set({ printSpeed: v })} accent={accent} label="帳票印刷の速度を重視する（大量ページの作成を優先）" />
      <Toggle on={e.onePageRow} onChange={(v) => set({ onePageRow: v })} accent={accent} label="1行のみの改ページを抑制する（1行だけが次ページに送られないようにする）" />
      <Toggle on={e.noteOnExcel} onChange={(v) => set({ noteOnExcel: v })} accent={accent} label="Excel／PDF出力で明細書の注意書きを印字する" />
      <Field label="試算表：予備費出力の選択"><select value={e.reserveOutput} onChange={(ev) => set({ reserveOutput: ev.target.value })} style={input}>{['予備費を標準方式で印字', '予備費の差異に計算結果を印字', '予備費の1行目に充当前の予算額を印字'].map((o) => <option key={o}>{o}</option>)}</select></Field>
    </div>
  );
}

/** 動作環境のうち印刷に反映される設定の一覧（影響範囲つき・確認のみ） */
export function EnvPrintSummary({ env, division, budget }: { env: EnvSettings; division: string; /** 予算の帳票：予算の内部取引消去も出す（確認メモ #334） */ budget?: boolean }) {
  const rows: [string, ReactNode, ScopeKind][] = [
    ['金額の書式', <>桁区切り：{env.thousandsSep}／負数：<span style={{ color: amountColor(-1, env), fontVariantNumeric: 'tabular-nums' }}>{formatAmount(-89012, env)}</span>（{env.negativeColor}）</>, '区分ごと'],
    ['0データ判定方法の変更', env.zeroCut ? '相殺結果が 0 円の項目を 0 データとみなす' : '相殺結果が 0 円の項目を 0 データとみなさない', '区分ごと'],
    ['和暦の 1 年の表記', env.eraGannen ? '「元年」と表記' : '「1年」と表記', '全区分共通'],
    ['試算表の費目行の計算方式', env.trialCalc, '全区分共通'],
    ...(budget ? [['予算の内部取引消去', env.budgetInternalOffset ? '内部取引を相殺する' : '内部取引を相殺しない', '全区分共通'] as [string, ReactNode, ScopeKind]] : []),
  ];
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <tbody>{rows.map(([k, v, scope]) => <tr key={k}><td style={{ ...TD, width: 176, fontSize: 14, fontWeight: 700, color: '#5b6773', padding: '6px 8px' }}>{k}</td><td style={{ ...TD, fontSize: 14, padding: '6px 8px' }}>{v}</td><td style={{ ...TD, width: 190, padding: '6px 8px', textAlign: 'right' }}><ScopeBadge kind={scope} label={scope === '区分ごと' ? `区分ごと（${division}）` : undefined} /></td></tr>)}</tbody>
      </table>
    </div>
  );
}

/* ---------------- 帳票ごとの印刷ダイアログ ---------------- */
export function PrintDialog({ open, onClose, report, accent, onPreview, data, keepOpenOnPreview }: { open: boolean; onClose: () => void; report: ReportDef | null; accent: string; onPreview: (title: string, opts: { from: string; to: string; output: string; hideZero?: boolean }) => void; /** 画面の実データ（省略時は帳票ごとのサンプル表） */ data?: TableData; /** プレビューを開いてもダイアログを閉じない（プレビューを後ろに重ねて描画する呼び出し側向け） */ keepOpenOnPreview?: boolean }) {
  // 帳票は開く前に決まっている（印刷画面の中で帳票を選び直さない）
  const cur = report;
  if (!cur) return null;
  return (
    <Modal open={open} onClose={onClose} width={880} title={<>{cur.name} の印刷 <span style={{ fontSize: 12, color: '#7a8794', fontWeight: 500, marginLeft: 8 }}>{cur.cat}</span></>}>
      <PrintFlow key={cur.id} report={cur} accent={accent} data={data} onClose={onClose} onPreview={(title, opts) => { onPreview(title, opts); if (!keepOpenOnPreview) onClose(); }} />
    </Modal>
  );
}

/* ---------------- 各帳票画面に置く「印刷」ボタン（依頼書 5.1.1） ---------------- */
export function PrintButton({ reportName, accent, data, label = '印刷', small, solid, style }: { reportName: string; accent: string; /** 画面に表示中の表データ（省略時はサンプル表） */ data?: TableData; label?: string; small?: boolean; solid?: boolean; style?: CSSProperties }) {
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<{ title: string; opts: { from: string; to: string; output: string; hideZero?: boolean } } | null>(null);
  const report = useMemo(() => findReport(reportName), [reportName]);
  return (
    <>
      <button type="button" className="btn-outline" onClick={() => setOpen(true)} title={`${report.name} を印刷（期間・詳細設定・出力先を指定）`} style={{ ...btn(accent, !!solid, small), display: 'inline-flex', alignItems: 'center', gap: 6, ...style }}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9V3h12v6" /><rect x="3" y="9" width="18" height="9" rx="2" /><path d="M7 14h10v7H7z" /></svg>
        {label}
      </button>
      <PrintDialog open={open} onClose={() => setOpen(false)} report={report} accent={accent} data={data} keepOpenOnPreview onPreview={(title, opts) => setPreview({ title, opts })} />
      <PreviewModal open={!!preview} onClose={() => setPreview(null)} title={preview?.title ?? ''} opts={preview?.opts} accent={accent} data={preview ? (preview.title === report.name && data ? data : sampleReportData(preview.title)) : undefined} />
    </>
  );
}

/* ---------------- プレビュー ---------------- */
export function PreviewModal({ open, onClose, title, opts, pages = 3, accent, children, data, hideZero }: { open: boolean; onClose: () => void; title: string; opts?: { from: string; to: string; output: string; hideZero?: boolean }; pages?: number; accent: string; children?: ReactNode; /** 印刷・Excel・PDF に使う表データ（省略時はサンプル表） */ data?: TableData; /** 0円行を省く（「0データを表示しない」）。省略時は印刷の流れで指定した値 */ hideZero?: boolean }) {
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const toast = useToast();
  const s = useSession();
  const zero = hideZero ?? opts?.hideZero ?? false;
  const shown = data ? (zero ? dropZeroRows(data) : { data, dropped: 0 }) : null;
  const sample = !data && !children ? samplePageRows(page) : [];
  const sampleShown = zero ? sample.filter((r) => r.slice(1).some((v) => v !== 0)) : sample;
  const dropped = shown ? shown.dropped : sample.length - sampleShown.length;
  const pageCount = data && !children ? 1 : pages;
  const line = s.env.colorReports ? s.env.lineColor : '#9aa5b1';
  const shadeBg = s.print.items.shade ? (s.env.colorReports ? s.env.shadeColor : '#eef2f6') : '#fff';
  return (
    <Modal open={open} onClose={onClose} width={900} title={<>印刷プレビュー <span style={{ fontSize: 14, color: '#7a8794', fontWeight: 500, marginLeft: 8 }}>{title}</span></>}>
      <ToastView msg={toast.msg} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 16px', borderBottom: '1px solid #eef2f5', background: '#f8fafc', flexWrap: 'wrap' }}>
        <button type="button" onClick={() => setPage((x) => Math.max(1, x - 1))} style={btn('#5b6773', false, true)}>前ページ</button>
        <span style={{ fontSize: 14, fontVariantNumeric: 'tabular-nums' }}>{Math.min(page, pageCount)} / {pageCount}</span>
        <button type="button" onClick={() => setPage((x) => Math.min(pageCount, x + 1))} style={btn('#5b6773', false, true)}>次ページ</button>
        <button type="button" onClick={() => setZoom((z) => Math.min(1.6, z + 0.2))} style={btn('#5b6773', false, true)}>拡大</button>
        <button type="button" onClick={() => setZoom((z) => Math.max(0.6, z - 0.2))} style={btn('#5b6773', false, true)}>縮小</button>
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
          <button type="button" onClick={onClose} style={btn(accent, false, true)}>閉じる</button>
        </span>
      </div>
      <div style={{ background: '#5f6b77', padding: 20, maxHeight: '70vh', overflow: 'auto' }}>
        <div style={{ width: 640 * zoom, minHeight: 880 * zoom, margin: '0 auto', background: '#fff', boxShadow: '0 10px 30px rgba(0,0,0,.35)', padding: 36 * zoom, fontSize: 12 * zoom, color: '#22303c', fontFamily: "'Noto Sans JP', serif", transformOrigin: 'top center' }}>
          {s.print.items.corp && <div style={{ fontSize: 12 * zoom, color: '#5b6773' }}>{s.env.hideCorpName ? '' : '社会福祉法人 チャイルド保育園　'}{s.division}</div>}
          <div style={{ textAlign: 'center', fontSize: 16 * zoom, fontWeight: 700, margin: `${8 * zoom}px 0 ${4 * zoom}px`, letterSpacing: '.1em' }}>{title}</div>
          {opts && <div style={{ textAlign: 'center', fontSize: 12 * zoom, color: '#5b6773', marginBottom: 12 * zoom }}>（自）{opts.from}　（至）{opts.to}　　単位：円</div>}
          {children ?? (shown ? <DataPage zoom={zoom} data={shown.data} shade={shadeBg} line={line} env={s.env} /> : <DataPage zoom={zoom} data={{ header: SAMPLE_HEADER, rows: sampleShown }} shade={shadeBg} line={line} env={s.env} groupRows />)}
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 16 * zoom, fontSize: 12 * zoom, color: '#7a8794' }}>
            <span>{s.print.items.date ? `印刷日 2026/09/10` : ''}</span>
            {s.print.items.stamp && <span style={{ display: 'flex', gap: 4 }}>{s.print.stamps.filter(Boolean).map((n) => <span key={n} style={{ width: 44 * zoom, height: 44 * zoom, border: '1px solid #9aa5b1', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>{n}</span>)}</span>}
            <span>{s.print.items.page ? `- ${(s.print.pageStart || 1) + Math.min(page, pageCount) - 1} -` : ''}</span>
          </div>
        </div>
      </div>
      {!children && <div style={{ padding: '8px 16px', fontSize: 12, color: '#9aa5b1', display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <span style={{ color: '#5b6773' }}>金額の書式：桁区切り {s.env.thousandsSep}・負数 {formatAmount(-1234, s.env)}（{s.env.negativeColor}）　／　0円の行：{zero ? `表示しない${dropped ? `（${dropped} 行を省略）` : ''}` : '表示する'}</span>
      </div>}
    </Modal>
  );
}
const SAMPLE_HEADER = ['勘定科目', '前月繰越', '借方', '貸方', '残高'];
const sampleCell = (i: number) => (i * 7919) % 1000000 + 12000;
/** サンプル帳票の1ページ分（22行）。プレビュー表示と印刷・Excel・PDF 出力で共用。0円行と負数の残高を含む */
function samplePageRows(page: number): (string | number)[][] {
  return Array.from({ length: 22 }, (_, k) => k + (page - 1) * 22).map((i) => {
    const name = i % 6 === 0 ? '流動資産' : ['現金', '普通預金', '当座預金', '事業未収金', '立替金'][i % 5];
    if (i % 11 === 7) return [name, 0, 0, 0, 0];
    const open = sampleCell(i), dr = sampleCell(i + 1) % 90000, cr = sampleCell(i + 2) % 70000;
    return i % 13 === 5 ? [name, 0, dr, dr + cr, -cr] : [name, open, dr, cr, open + dr - cr];
  });
}
/** 表データを帳票風に描画（金額は動作環境の書式、負数は指定色） */
function DataPage({ zoom, data, shade, line, env, groupRows }: { zoom: number; data: TableData; shade: string; line: string; env: EnvSettings; groupRows?: boolean }) {
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 * zoom }}>
      <thead><tr>{data.header.map((h, i) => <th key={i} style={{ border: '1px solid ' + line, padding: 3 * zoom, background: shade, textAlign: typeof data.rows[0]?.[i] === 'number' ? 'right' : 'left', fontWeight: 700 }}>{h}</th>)}</tr></thead>
      <tbody>{data.rows.map((r, i) => {
        const group = groupRows && r[0] === '流動資産';
        return <tr key={i} style={{ background: group ? shade : '#fff' }}>{r.map((v, k) => <td key={k} style={{ border: '1px solid ' + line, padding: 3 * zoom, paddingLeft: (k === 0 && groupRows && !group ? 12 : 3) * zoom, textAlign: typeof v === 'number' ? 'right' : 'left', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', fontWeight: group && k === 0 ? 700 : 400, color: typeof v === 'number' ? amountColor(v, env) : undefined }}>{typeof v === 'number' ? formatAmount(v, env) : v}</td>)}</tr>;
      })}</tbody>
    </table>
  );
}

/* ---------------- 決算書 共通印刷設定（確認メモ #238：全帳票共通ではなく、決算書の印刷設定にした） ---------------- */
/** 「0データを印刷しない」の除外科目（旧【0データの除外科目設定】）：0円でも印刷したい科目を指定する。法人内で共通 */
function ZeroExcludeCard({ accent }: { accent: string }) {
  const toast = useToast();
  const fundItems = Array.from(new Set(ACCOUNT_META.filter((m) => m.fund && m.fund !== '—' && m.fund !== '（支払資金）').map((m) => m.fund)));
  const bsItems = ACCOUNT_META.map((m) => m.name);
  const [fund, setFund] = useState<string[]>(['委託費収入', '利用者等利用料収入（一般）'].filter((x) => fundItems.includes(x)));
  const [bs, setBs] = useState<string[]>(['現金', '普通預金（本部）'].filter((x) => bsItems.includes(x)));
  const [open, setOpen] = useState(false);
  const toggle = (list: string[], set: (v: string[]) => void, x: string) => set(list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);
  const col = (title: string, items: string[], list: string[], set: (v: string[]) => void) => (
    <div style={card}>
      <div style={cardHead}>{title}<span style={{ fontSize: 12, fontWeight: 600, color: '#5b6773', marginLeft: 6 }}>{list.length} 科目</span><button type="button" onClick={() => set([])} style={{ ...btn('#5b6773', false, true), marginLeft: 'auto' }}>全て OFF</button></div>
      <div style={{ maxHeight: 300, overflow: 'auto' }}>{items.map((x) => <label key={x} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '5px 12px', fontSize: 14, borderTop: '1px solid #f1f4f7', background: list.includes(x) ? '#fffbe6' : '#fff', cursor: 'pointer' }}><input type="checkbox" checked={list.includes(x)} onChange={() => toggle(list, set, x)} />{x}</label>)}</div>
    </div>
  );
  return (
    <div style={card} data-zero-exclude>
      <ToastView msg={toast.msg} />
      <div style={cardHead}>「0データを印刷しない」の除外科目<ScopeBadge kind="決算書共通" /></div>
      <div style={{ padding: 14, display: 'grid', gap: 10, fontSize: 14 }}>
        <div style={{ color: '#5b6773' }}>決算書の詳細設定で「0データを表示しない」を有効にしていても、ここで指定した科目は 0 円のまま印刷します。法人内で共通の設定です。</div>
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
          <span>資金科目 <b>{fund.length}</b> 科目</span><span>貸借・事業科目 <b>{bs.length}</b> 科目</span>
          <button type="button" onClick={() => setOpen(true)} style={{ ...btn(accent, false, true), marginLeft: 'auto' }}>除外科目を指定する</button>
        </div>
        {(fund.length > 0 || bs.length > 0) && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{[...fund, ...bs].map((x) => <span key={x} style={{ fontSize: 12, padding: '2px 8px', borderRadius: 8, background: '#fff7cc', border: '1px solid #f3e3a0' }}>{x}</span>)}</div>}
      </div>
      <Modal open={open} onClose={() => setOpen(false)} width={760} title="「0データを印刷しない」の除外科目設定">
        <div style={{ padding: '14px 22px 18px', display: 'grid', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>{col('資金科目', fundItems, fund, setFund)}{col('貸借・事業科目', bsItems, bs, setBs)}</div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}><button type="button" onClick={() => setOpen(false)} style={btn()}>キャンセル</button><button type="button" className="submit-btn" onClick={() => { setOpen(false); toast.show(`除外科目を保存しました（資金 ${fund.length}・貸借事業 ${bs.length}）`); }} style={btn(accent, true)}>保存</button></div>
        </div>
      </Modal>
    </div>
  );
}

function FormSelectCard() {
  const s = useSession();
  const can = omittable(s.tree);
  const set = (key: string, on: boolean) => setSession({ print: { ...s.print, forms: { ...s.print.forms, [key]: on } } });
  return (
    <div style={card} data-form-select>
      <div style={cardHead}>帳票選択（決算書・別紙・準決算書で使う様式）</div>
      <div style={{ padding: 14, display: 'grid', gap: 12 }}>
        <div style={{ fontSize: 14, color: '#5b6773', lineHeight: 1.7 }}>使用にした様式だけが、帳票の印刷の一覧に出ます。区分階層（事業区分・拠点区分の数）によって省略できる様式は、既定で省略しています。<br />現在の区分階層：事業区分 {can.事業区分 ? '1つ（第二様式を省略できます）' : '複数（第二様式が必要）'}／拠点区分 {can.拠点区分 ? '各1つ（第三様式を省略できます）' : '複数の事業区分あり（第三様式が必要）'}</div>
        {FORM_GROUPS.map((g) => (
          <div key={g.title}>
            <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>{g.title}</div>
            <div style={{ display: 'grid', gap: 4 }}>
              {g.items.map((it) => { const on = formEnabled(s.print.forms, it.key, s.tree); const omit = !!it.omit && can[it.omit]; return (
                <label key={it.key} data-form={it.key} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, padding: '4px 8px', borderRadius: 8, background: on ? 'transparent' : '#f6f8fa', color: on ? '#22303c' : '#8290a0' }}>
                  <input type="checkbox" checked={on} onChange={() => set(it.key, !on)} /><b style={{ minWidth: 76, fontVariantNumeric: 'tabular-nums' }}>{it.label}</b>{it.name}<span style={{ fontSize: 12, color: on ? '#1f7a52' : '#8290a0', fontWeight: 700 }}>{on ? '使用' : '省略'}</span>
                  {omit && <span style={{ fontSize: 12, fontWeight: 700, padding: '1px 6px', borderRadius: 6, background: '#eaf5ef', color: '#1f7a52' }}>省略できる様式</span>}
                  {!omit && it.omit && <span style={{ fontSize: 12, fontWeight: 700, padding: '1px 6px', borderRadius: 6, background: '#fff7e6', color: '#8a5a00' }}>区分階層上は必要</span>}
                </label>
              ); })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* 現行【共通の印刷設定】ダイアログ（マニュアル 7.1.2）と同じ並びにする */
/** 印刷位置・行の間隔に「個別の設定を使う」は置かない（確認メモ #414／#415） */
const COMMON_DEPTHS = ['大区分まで印刷', '中区分まで印刷', '小区分まで印刷', '細区分まで印刷', '細々区分まで印刷'];
const COMMON_GAPS = ['上・下空き', '上のみ空き', '空きなし'];
const FOOT_REPORTS = ['資金収支計算書（第一号第一様式）', '資金収支計算書（第一号第四様式）', '事業活動計算書', '貸借対照表'];
const STD_FORMAT = { widthName: 60, widthAmount: 28, fontHeader: 'Noto Sans JP 11pt', fontHeaderItem: 'Noto Sans JP 9pt', fontName: 'Noto Sans JP 9pt', fontAmount: 'Noto Sans JP 9pt', fontRemark: 'Noto Sans JP 9pt' };
type CommonFormat = typeof STD_FORMAT;

function RadioRow({ name, options, value, onChange, accent }: { name: string; options: string[]; value: string; onChange: (v: string) => void; accent: string }) {
  return (
    <div role="radiogroup" aria-label={name} style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      {options.map((o) => {
        const on = o === value;
        return (
          <label key={o} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px', borderRadius: 8, border: '1px solid ' + (on ? accent : '#dde4ea'), background: on ? '#f4f8f6' : '#fff', fontSize: 14, fontWeight: on ? 700 : 500, cursor: 'pointer', whiteSpace: 'nowrap' }}>
            <input type="radio" name={name} checked={on} onChange={() => onChange(o)} style={{ accentColor: accent }} />{o}
          </label>
        );
      })}
    </div>
  );
}

const mmInput = (v: number, on: (n: number) => void) => <input className="field-input" value={String(v)} onChange={(e) => on(Number(e.target.value.replace(/[^0-9]/g, '')) || 0)} inputMode="numeric" style={numInput} />;
const fontSelect = (v: string, on: (x: string) => void) => <select value={v} onChange={(e) => on(e.target.value)} style={input}>{FONTS.map((o) => <option key={o}>{o}</option>)}</select>;

export function CommonPrintSettingsPage({ variant, accent }: { variant: 'form' | 'sheet'; accent: string }) {
  const s = useSession();
  const p = s.print;
  const set = (patch: Partial<PrintCommon>) => setSession({ print: { ...p, ...patch } });
  const toast = useToast();
  // 最後に「決定」した時点の値。「中止」でここへ戻す
  const [base, setBase] = useState<PrintCommon>(p);
  const dirty = JSON.stringify(base) !== JSON.stringify(p);
  const [preview, setPreview] = useState(false);
  const [stamps, setStamps] = useState<string[] | null>(null);
  const [footList, setFootList] = useState(false);
  const [foot, setFoot] = useState<string | null>(null);
  const [footText, setFootText] = useState('');
  const [fmt, setFmt] = useState<CommonFormat | null>(null);
  const [inner, setInner] = useState<InnerFormat | null>(null);
  const item = (k: string) => !!p.items[k];
  const setItem = (k: string, v: boolean) => set({ items: { ...p.items, [k]: v } });
  const gapNow = COMMON_GAPS.includes(p.lineGap) ? p.lineGap : '上・下空き';
  const gapOff = gapNow === '空きなし';
  const note: CSSProperties = { fontSize: 12, color: '#8290a0', lineHeight: 1.6 };
  const small = (on: boolean): CSSProperties => ({ ...btn('#5b6773', false, true), opacity: on ? 1 : 0.45, cursor: on ? 'pointer' : 'default' });
  const inn = p.inner ?? DEFAULT_INNER_FORMAT;
  const openFmt = () => setFmt({ widthName: p.widthName, widthAmount: p.widthAmount, fontHeader: p.fontHeader, fontHeaderItem: p.fontHeaderItem ?? STD_FORMAT.fontHeaderItem, fontName: p.fontName, fontAmount: p.fontAmount, fontRemark: p.fontRemark ?? STD_FORMAT.fontRemark });

  return (
    <SettingsShell variant={variant} editing={dirty} title={displayName('共通の印刷設定')} desc={<>各帳票の詳細設定にある「共通の印刷設定を反映」で、ここの値をその帳票に写します。</>} actions={<>
      <ScreenPrintMenu page="共通の印刷設定" accent={accent} />
      <IconButton icon="eye" label="プレビューで確認" data-common-preview onClick={() => setPreview(true)} />
      <LoadDivisionSettings icon accent={accent} kind="印刷設定" onDone={(from) => toast.show(`「${from}」の印刷設定を読み込みました`)} />
    </>}>
      <ToastView msg={toast.msg} />
      <div style={{ padding: '16px 22px 0' }}>
        <Notice>仕訳日記帳・元帳・試算表・予算書など、決算書以外の帳票は、それぞれの詳細設定だけで印刷の内容を決めます。決算書の帳票も、帳票ごとに変えたい項目は詳細設定で変更できます。</Notice>
        {/* 中止・決定は説明文のすぐ下に置く */}
        <div data-common-actions style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 8, marginTop: 12 }}>
      {dirty && <span data-common-dirty style={{ fontSize: 12, fontWeight: 700, padding: '3px 8px', borderRadius: 8, background: '#fff7e6', color: '#8a5a00', alignSelf: 'center' }}>決定で変更内容を確定してください。</span>}
      <button type="button" data-common-cancel disabled={!dirty} onClick={() => { setSession({ print: base }); toast.show('変更を取り消し、最後に決定した設定に戻しました'); }} style={{ ...btn(), opacity: dirty ? 1 : 0.45, cursor: dirty ? 'pointer' : 'default' }}>中止</button>
      <button type="button" className="submit-btn" data-common-save onClick={() => { setBase(p); toast.show('決算書 共通印刷設定を保存しました'); }} style={btn(accent, true)}>決定</button>
        </div>
      </div>
      <div data-common-main style={{ padding: 22, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 18, alignItems: 'start' }}>
        <div style={{ display: 'grid', gap: 18 }}>
          <div style={card} data-common-sec="印刷位置">
            <div style={cardHead}>印刷位置</div>
            <div style={{ padding: 14, display: 'grid', gap: 8 }}>
              <div style={note}>印刷する勘定科目の範囲</div>
              <RadioRow name="印刷位置" options={COMMON_DEPTHS} value={COMMON_DEPTHS.includes(p.depth) ? p.depth : '細々区分まで印刷'} onChange={(v) => set({ depth: v })} accent={accent} />
            </div>
          </div>
          <div style={card} data-common-sec="行の間隔">
            <div style={cardHead}>行の間隔</div>
            <div style={{ padding: 14, display: 'grid', gap: 10 }}>
              <RadioRow name="行の間隔" options={COMMON_GAPS} value={gapNow} onChange={(v) => set({ lineGap: v })} accent={accent} />
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, color: gapOff ? '#9aa5b1' : '#22303c' }}>空きの間隔
                <select value={p.gapSize} onChange={(e) => set({ gapSize: e.target.value })} disabled={gapOff} style={{ ...input, width: 120 }}>{['1mm', '2mm', '3mm', '4mm'].map((o) => <option key={o}>{o}</option>)}</select>
                <span style={note}>上・下空き／上のみ空きのとき選べます</span>
              </label>
            </div>
          </div>
          <div style={card} data-common-sec="内訳帳票設定">
            <div style={cardHead}>内訳帳票設定</div>
            <div style={{ padding: 14, display: 'grid', gap: 8, fontSize: 14 }}>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer' }}><input type="checkbox" checked={p.twoLineNames} onChange={(e) => set({ twoLineNames: e.target.checked })} style={{ accentColor: accent }} />項目名を二行で印刷する</label>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer' }}><input type="checkbox" checked={p.autoFontHeader} onChange={(e) => set({ autoFontHeader: e.target.checked })} style={{ accentColor: accent }} />項目名のフォントサイズを自動調整する</label>
              <label style={{ display: 'flex', gap: 10, alignItems: 'center' }}>1ページの区分数<select value={String(p.perPage)} onChange={(e) => set({ perPage: Number(e.target.value) })} style={{ ...input, width: 90 }}>{[4, 5, 6, 7, 8].map((o) => <option key={o}>{o}</option>)}</select></label>
            </div>
          </div>
          <div style={card} data-common-sec="印刷位置調整">
            <div style={cardHead}>印刷位置調整・印刷書式</div>
            <div style={{ padding: 14, display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'center' }}>
              {/* 帳票の詳細設定の印刷位置調整と同じ、上方向・右方向への移動量のスピンボタン（自由入力と▲▼で 1mm ずつ。確認メモ #457・#460）。
                  値は offsetY（下がプラス）・offsetX（右がプラス）に持つので、上方向は符号を反転する */}
              <div data-common-pos style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
                {([['上方向への移動量', String(-p.offsetY || 0), (x: string) => set({ offsetY: -(parseFloat(x) || 0) })], ['右方向への移動量', String(p.offsetX), (x: string) => set({ offsetX: parseFloat(x) || 0 })]] as const).map(([l, v, on]) => (
                  <div key={l} style={{ display: 'grid', gap: 3 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: '#8290a0' }}>{l}</span>
                    <PosSpin value={v} label={l} onCommit={on} />
                  </div>
                ))}
              </div>
              <div style={{ display: 'grid', gap: 10, flex: 1, minWidth: 220 }}>
                <div style={{ display: 'grid', gap: 2 }}><button type="button" data-open-format onClick={openFmt} style={{ ...btn(), justifySelf: 'start' }}>印刷書式</button><span style={note}>科目 {p.widthName}mm／金額 {p.widthAmount}mm・科目名 {p.fontName}</span></div>
                <div style={{ display: 'grid', gap: 2 }}><button type="button" data-open-inner-format onClick={() => setInner({ ...inn })} style={{ ...btn(), justifySelf: 'start' }}>内訳書の印刷書式</button><span style={note}>{inn.paper}・{inn.orient}／科目 {inn.widthName}mm／金額 {inn.widthAmount}mm</span></div>
              </div>
            </div>
          </div>
        </div>
        <div style={card} data-common-sec="印刷項目の切替え">
          <div style={cardHead}>印刷項目の切替え</div>
          <div style={{ padding: '6px 14px 10px' }}>
            {PRINT_ITEMS.map(([k, label], i) => {
              const dis = k === 'head2' && !item('top');
              return (
                <div key={k} data-print-item={k} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '7px 0', borderTop: i ? '1px solid #f1f4f7' : 'none' }}>
                  <label style={{ flex: 1, minWidth: 240, display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 14, lineHeight: 1.5, color: dis ? '#9aa5b1' : '#22303c', cursor: dis ? 'default' : 'pointer' }}>
                    <input type="checkbox" checked={item(k)} disabled={dis} onChange={(e) => setItem(k, e.target.checked)} style={{ accentColor: accent, marginTop: 4 }} />
                    <span>{label}
                      {k === 'zero' && <span style={{ ...note, display: 'block' }}>決算書の各帳票の初期値です。帳票ごとに変更できます</span>}
                      {k === 'head2' && <span style={{ ...note, display: 'block' }}>「常に最上行の上に横線を印刷する」を有効にすると選べます</span>}
                      {k === 'stamp' && item('stamp') && <span style={{ ...note, display: 'block' }}>{p.stamps.filter(Boolean).join('・') || '氏名が未入力です'}</span>}
                    </span>
                  </label>
                  {k === 'stamp' && <button type="button" data-open-stamp disabled={!item('stamp')} onClick={() => setStamps([...p.stamps])} style={small(item('stamp'))}>捺印欄</button>}
                  {k === 'note' && <button type="button" data-open-footnote disabled={!item('note')} onClick={() => setFootList(true)} style={small(item('note'))}>脚注編集</button>}
                  {k === 'page' && <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14, color: item('page') ? '#5b6773' : '#9aa5b1' }}>開始番号<input className="field-input" value={String(p.pageStart)} disabled={!item('page')} onChange={(e) => set({ pageStart: parseInt(e.target.value.replace(/[^0-9]/g, ''), 10) || 1 })} inputMode="numeric" style={{ ...numInput, width: 64, padding: '4px 8px' }} /></label>}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 現行では別のメニューや動作環境にある設定。決算書の印刷に関わるのでここにまとめる */}
      <div data-common-extra style={{ padding: '0 22px 22px', display: 'grid', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap', borderTop: '1px solid #e2e8ee', paddingTop: 16 }}>
          <span style={{ fontSize: 14, fontWeight: 800, color: '#3d4a56' }}>あわせて使う設定</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: 18, alignItems: 'start' }}>
          <FormSelectCard />
          <div style={{ display: 'grid', gap: 18 }}>
            <ZeroExcludeCard accent={accent} />
            <div style={card}>
              <div style={cardHead}>帳票の印字</div>
              <div style={{ padding: 14 }}><ReportStyleSettings accent={accent} /></div>
            </div>
          </div>
        </div>
      </div>

      {/* 捺印欄 */}
      <Modal open={!!stamps} onClose={() => setStamps(null)} width={520} title="捺印欄">
        {stamps && <div style={{ padding: '14px 22px 18px', display: 'grid', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>{stamps.map((v, i) => <Field key={i} label={`捺印欄 ${i + 1}`}><input className="field-input" value={v} onChange={(e) => setStamps(stamps.map((x, k) => (k === i ? e.target.value : x)))} style={input} /></Field>)}</div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}><button type="button" onClick={() => setStamps(null)} style={btn()}>キャンセル</button><button type="button" className="submit-btn" onClick={() => { set({ stamps }); setStamps(null); }} style={btn(accent, true)}>保存</button></div>
        </div>}
      </Modal>

      {/* 脚注編集：帳票一覧 */}
      <Modal open={footList} onClose={() => setFootList(false)} width={620} title="脚注編集">
        <div style={{ padding: '14px 22px 18px', display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}><HelpTip text="帳票をクリックすると、脚注を編集できます" /></div>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}><tbody>{FOOT_REPORTS.map((r) => (
            <tr key={r} data-foot-report={r} className="row-hover" onClick={() => { setFoot(r); setFootText(p.footnotes[r] ?? ''); }}>
              <td style={{ ...TD, fontSize: 14 }}>{r}</td>
              <td style={{ ...TD, fontSize: 12, color: '#7a8794' }}>{p.footnotes[r] ? p.footnotes[r].slice(0, 24) + (p.footnotes[r].length > 24 ? '…' : '') : '（未設定）'}</td>
              <td style={{ ...TD, width: 60, textAlign: 'center' }}><IconButton icon="edit" label="編集" above size={30} onClick={() => { setFoot(r); setFootText(p.footnotes[r] ?? ''); }} color="#3d4a57" /></td>
            </tr>
          ))}</tbody></table>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}><button type="button" onClick={() => setFootList(false)} style={btn()}>キャンセル</button></div>
        </div>
      </Modal>
      <Modal open={!!foot} onClose={() => setFoot(null)} width={560} title={`脚注編集：${foot ?? ''}`}>
        <div style={{ padding: '14px 22px 18px', display: 'grid', gap: 10 }}>
          <textarea value={footText} onChange={(e) => setFootText(e.target.value)} rows={5} placeholder="（注）予備費の充当額 ○○円 は …" style={{ ...input, resize: 'vertical', lineHeight: 1.7 }} />
          <Notice tone="warn">長すぎると2ページ目に送られることがあります。</Notice>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}><button type="button" onClick={() => setFoot(null)} style={btn()}>キャンセル</button><button type="button" className="submit-btn" onClick={() => { if (foot) set({ footnotes: { ...p.footnotes, [foot]: footText } }); setFoot(null); }} style={btn(accent, true)}>保存</button></div>
        </div>
      </Modal>

      {/* 共通の印刷書式設定 */}
      <Modal open={!!fmt} onClose={() => setFmt(null)} width={600} title="共通の印刷書式設定">
        {fmt && <div style={{ padding: '14px 22px 18px', display: 'grid', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Field label="印刷幅：科目（mm）">{mmInput(fmt.widthName, (n) => setFmt({ ...fmt, widthName: n }))}</Field>
            <Field label="印刷幅：金額（mm）">{mmInput(fmt.widthAmount, (n) => setFmt({ ...fmt, widthAmount: n }))}</Field>
            {([['fontHeader', 'ヘッダー'], ['fontHeaderItem', 'ヘッダー項目名'], ['fontName', '科目名'], ['fontAmount', '金額'], ['fontRemark', '備考']] as const).map(([k, l]) => <Field key={k} label={`フォント：${l}`}>{fontSelect(fmt[k], (v) => setFmt({ ...fmt, [k]: v }))}</Field>)}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={() => setFmt({ ...STD_FORMAT })} style={btn()}>リセット</button>
            <span style={{ flex: 1 }} />
            <button type="button" onClick={() => setFmt(null)} style={btn()}>キャンセル</button>
            <button type="button" className="submit-btn" onClick={() => { set(fmt); setFmt(null); }} style={btn(accent, true)}>保存</button>
          </div>
        </div>}
      </Modal>

      {/* 内訳書の共通の印刷書式 */}
      <Modal open={!!inner} onClose={() => setInner(null)} width={640} title="内訳書 - 共通の印刷書式設定">
        {inner && <div style={{ padding: '14px 22px 18px', display: 'grid', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <Field label="用紙サイズ"><select value={inner.paper} onChange={(e) => setInner({ ...inner, paper: e.target.value as InnerFormat['paper'] })} style={input}><option value="A4">A4</option><option value="A3">A3（A3 対応プリンターのみ）</option></select></Field>
            <Field label="用紙方向"><select value={inner.orient} onChange={(e) => setInner({ ...inner, orient: e.target.value as InnerFormat['orient'] })} style={input}><option>縦</option><option>横</option></select></Field>
            {([['fontHeader', 'ヘッダー'], ['fontHeaderItem', 'ヘッダー項目名'], ['fontName', '科目名'], ['fontAmount', '金額']] as const).map(([k, l]) => <Field key={k} label={`フォント：${l}`}>{fontSelect(inner[k], (v) => setInner({ ...inner, [k]: v }))}</Field>)}
            <Field label="印刷幅：科目（mm）">{mmInput(inner.widthName, (n) => setInner({ ...inner, widthName: n }))}</Field>
            <Field label="印刷幅：金額（mm）">{mmInput(inner.widthAmount, (n) => setInner({ ...inner, widthAmount: n }))}</Field>
          </div>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, cursor: 'pointer' }}><input type="checkbox" checked={inner.deptEveryPage} onChange={(e) => setInner({ ...inner, deptEveryPage: e.target.checked })} style={{ accentColor: accent }} />2ページ以降も部門名を印刷する</label>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={() => setInner({ ...DEFAULT_INNER_FORMAT })} style={btn()}>リセット</button>
            <span style={{ flex: 1 }} />
            <button type="button" onClick={() => setInner(null)} style={btn()}>キャンセル</button>
            <button type="button" className="submit-btn" onClick={() => { set({ inner }); setInner(null); }} style={btn(accent, true)}>保存</button>
          </div>
        </div>}
      </Modal>

      <PreviewModal open={preview} onClose={() => setPreview(false)} title="資金収支計算書（共通設定の確認）" opts={{ from: '令和8年4月1日', to: '令和8年8月31日', output: OUTPUTS[1] }} accent={accent} hideZero={!!p.items.zero} />
    </SettingsShell>
  );
}

export function PrintTableHead({ cols }: { cols: string[] }) { return <thead><tr>{cols.map((c) => <th key={c} style={TH}>{c}</th>)}</tr></thead>; }
