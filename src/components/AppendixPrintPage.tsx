// 別紙（注記・附属明細書・財産目録）（依頼書 5.5.3・5.1.1、マニュアル 7.5.2・7.5.3・4.7）
//   印刷メニュー「別紙」の画面。左で別紙を選び、右でその別紙の「設定・編集」と「印刷」を行う。
//   保守メニューにあった「財産目録設定」「計算書類に対する注記（法人全体用／拠点区分用）」は重複のため、この画面に一本化した。
//   附属明細書の明細入力も、印刷の準備としてここに置く（科目設定・監視は「決算附属明細書設定」）。
//   合算テーブル（内訳表の横軸）は、内訳表の帳票ごとに指定できるので置かない（確認メモ #493）。
//   印刷は画面内で完結：出力先（基本条件つき）・詳細設定・設定・編集 のタブを横に並べる（収支分析表と同じ構成。確認メモ #503）。
//   保存は帳票ごと（確認メモ #512）：各帳票の 設定・編集 の下に「キャンセル」「保存」を置く（収支分析表と同じ構成）。
//     キャンセルはその帳票の保存していない変更を破棄し、最後に保存した内容へ戻す。保存していない帳票は左の一覧に「未保存」と出す。
//   確認メモ #238：メニューの「別紙」は廃止し、「帳票の印刷」の中区分の1つにした（embedded で帳票の印刷の中に描く）。
//     小区分は 計算書類に対する注記／附属明細書（別紙3）／財産目録。表示条件（帳票選択・就労支援・授産）を満たさない別紙は一覧に出さない。
//     ⑩⑪ は共通印刷設定＝有（印刷の詳細設定に「共通の印刷設定を反映」を置く）。

import { DONATION_KINDS, DONOR_ATTRS, getDonations } from '../store/donationStore';
import { getKokko } from '../store/kokkoStore';
import { getHojo, hojoToCells } from '../store/hojoStore';
import { getHojoConf } from '../store/hojoConfStore';
import { HOJO_COLS, HOJO_NUM, HOJO_SAMPLE, HojoDetail, hojoConfRows, hojoTable } from './HojoDetail';
import { stmtAccounts } from './AttachedStatementsPage';
import { DEP_ASSETS } from './DepreciationPage';
import { Fragment, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { DepPrintPanel } from './DepPrintModal';
import { ExportDialog, runExport, type ExportSpec } from './ExportDialog';
import { Modal } from './Modal';
import { PreviewModal, PrintFlow, type ReportDef, type TableData } from './PrintCenter';
import { appendixSpec, formCond, formEnabled } from './printCatalog';
import { ImportExportDialog } from './ImportExportDialog';
import { KARIIRE_COLS, KARIIRE_NUM, KARIIRE_ROWS, KariireDetail, kariireTable } from './KariireDetail';
import { NOTE_TABLE_DEFS, NoteTablePickDialog, NoteTablesDialog, noteMarker, type NoteTables } from './NoteTables';
import { NUM, TD, TH } from './ReportShell';
import { ToastView, useToast } from './Toast';
import { FavStar, STAR_CSS } from './FavStar';
import { HelpTip, Notice, SettingsShell, btn, card, cardHead, input, numInput, toInt, yen } from './ui';
import { ACCOUNTS, displayName } from '../data';
import { divisionLabel, flattenDivisions, setSession, useSession, type Session } from '../store/session';

type Editor = 'note' | 'detail' | 'auto' | 'inventory' | 'tsumi' | 'kashi';
type Group = '計算書類に対する注記' | '附属明細書' | '財産目録';
interface Sheet { id: string; group: Group; no: string; name: string; unit: '法人全体' | '拠点区分' | ''; editor: Editor; /** 対象事業がない（就労支援・授産）。表示条件を満たさない */ na?: boolean; /** 自動作成の元になるデータ */ source?: string; /** 表示条件の説明 */ cond?: string; /** 帳票選択の様式キー（使用にしたときだけ表示） */ form?: string; /** 共通印刷設定＝有 */ common?: boolean }

/** 伝票登録時の明細書への登録画面で入力したデータから作る明細書の、作成元 */
const STMT_SOURCE = '伝票登録時に入力した明細データ';
const MARU = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩', '⑪', '⑫', '⑬', '⑭', '⑮', '⑯', '⑰', '⑱', '⑲'];
const SHUROU = '就労支援事業を行う区分（就労支援区分）があるとき';
const SHUROU_S = '就労支援区分（年間売上高5,000万円以下）があるとき';
/** 附属明細書（別紙3 ①〜⑲。⑮〜⑱ は多機能事業所用等の -2 様式あり）：[番号, 名称, 作成単位, 編集, 自動作成の元, 表示条件] */
const DETAIL_SHEETS: [string, string, Sheet['unit'], Editor, string?, string?][] = [
  [MARU[0], '借入金明細書', '法人全体', 'detail'],
  [MARU[1], '寄附金収益明細書', '法人全体', 'detail'],
  [MARU[2], '補助金事業等収益明細書', '法人全体', 'detail'],
  // 現行に明細入力がないので、伝票登録時に入力した明細データから自動で作成する（確認メモ #461）
  [MARU[3], '事業区分間及び拠点区分間繰入金明細書', '法人全体', 'auto', STMT_SOURCE],
  // ⑤⑭ 貸付金（借入金）残高明細書：明細の種類（短期・長期）ごとに入力する（確認メモ #515・#516）
  [MARU[4], '事業区分間及び拠点区分間貸付金（借入金）残高明細書', '法人全体', 'kashi'],
  // 基本金明細書・サービス区分間繰入金明細書も、伝票登録時の明細データから自動で作成する（確認メモ #500・#488）
  [MARU[5], '基本金明細書', '法人全体', 'auto', STMT_SOURCE],
  // 国庫補助金等特別積立金明細書：伝票登録時の明細データから作る（確認メモ #522）
  [MARU[6], '国庫補助金等特別積立金明細書', '法人全体', 'auto', STMT_SOURCE],
  [MARU[7], '基本財産及びその他の固定資産（有形・無形固定資産）の明細書', '拠点区分', 'auto', '固定資産台帳（減価償却）'],
  [MARU[8], '引当金明細書', '拠点区分', 'detail'],
  [MARU[9], '拠点区分資金収支明細書', '拠点区分', 'auto', '伝票（サービス区分ごとの集計）'],
  [MARU[10], '拠点区分事業活動明細書', '拠点区分', 'auto', '伝票（サービス区分ごとの集計）'],
  // 積立金・積立資産明細書：決算附属明細書設定で選んだ科目ごとに摘要を入れる（確認メモ #489）
  [MARU[11], '積立金・積立資産明細書', '拠点区分', 'tsumi'],
  [MARU[12], 'サービス区分間繰入金明細書', '拠点区分', 'auto', STMT_SOURCE],
  [MARU[13], 'サービス区分間貸付金（借入金）残高明細書', '拠点区分', 'kashi'],
  [MARU[14], '就労支援事業別事業活動明細書', '拠点区分', 'auto', undefined, `${SHUROU}、または${SHUROU_S}`],
  [MARU[14] + '-2', '就労支援事業別事業活動明細書（多機能事業所用等）', '拠点区分', 'auto', undefined, `${SHUROU}、または${SHUROU_S}`],
  [MARU[15], '就労支援事業製造原価明細書', '拠点区分', 'auto', undefined, SHUROU],
  [MARU[15] + '-2', '就労支援事業製造原価明細書（多機能事業所用等）', '拠点区分', 'auto', undefined, SHUROU],
  [MARU[16], '就労支援事業販管費明細書', '拠点区分', 'auto', undefined, SHUROU],
  [MARU[16] + '-2', '就労支援事業販管費明細書（多機能事業所用等）', '拠点区分', 'auto', undefined, SHUROU],
  [MARU[17], '就労支援事業明細書', '拠点区分', 'auto', undefined, SHUROU_S],
  [MARU[17] + '-2', '就労支援事業明細書（多機能事業所用等）', '拠点区分', 'auto', undefined, SHUROU_S],
  [MARU[18], '授産事業費用明細書', '拠点区分', 'auto', undefined, '授産事業を行う区分（授産事業区分）があるとき'],
];
/** 附属明細書の名前（①〜⑲。WAMNET連携附属明細書出力で使う） */
export const APPENDIX_SHEET_NAMES = DETAIL_SHEETS.map(([no, n]) => no + ' ' + n);
const SHEETS: Sheet[] = [
  { id: 'note-corp', group: '計算書類に対する注記', no: '注', name: '計算書類に対する注記（法人全体用）', unit: '法人全体', editor: 'note', form: 'note' },
  { id: 'note-base', group: '計算書類に対する注記', no: '注', name: '計算書類に対する注記（拠点区分用）', unit: '拠点区分', editor: 'note', form: 'note' },
  ...DETAIL_SHEETS.map(([no, name, unit, editor, source, cond], i): Sheet => ({ id: `d${i + 1}`, group: '附属明細書', no, name, unit, editor, source, cond, na: !!cond, form: i === 9 ? 'a10' : i === 10 ? 'a11' : undefined, common: i === 9 || i === 10 })),
  { id: 'inventory', group: '財産目録', no: '財', name: '財産目録', unit: '法人全体', editor: 'inventory' },
];
const GROUPS: Group[] = ['計算書類に対する注記', '附属明細書', '財産目録'];
/** お気に入り帳票（session の favReports）に入れる別紙の id の頭。帳票の印刷の帳票の id と分ける（確認メモ #598） */
export const APPENDIX_FAV_PREFIX = 'appx:';
/** お気に入り帳票の一覧に出す別紙の名前（附属明細書は ①〜⑲ の番号つき） */
export const APPENDIX_FAVS = SHEETS.map((x) => ({ id: APPENDIX_FAV_PREFIX + x.id, name: x.group === '附属明細書' ? `${x.no} ${x.name}` : x.name }));
const APPENDIX_OPEN_EVENT = 'appendix-open-sheet';
/** お気に入り帳票から別紙を開く。画面を開く前に呼ぶと、開いたときにその別紙を選ぶ */
export function openAppendixSheet(sheetId: string) {
  try { sessionStorage.setItem('proto-appendix:cur', sheetId); sessionStorage.setItem('proto-appendix:mode', '出力先'); } catch { /* ignore */ }
  window.dispatchEvent(new CustomEvent(APPENDIX_OPEN_EVENT, { detail: sheetId }));
}
/** 表示条件を満たすか（帳票選択で省略にした様式・対象事業のない明細書は満たさない） */
const sheetOk = (x: Sheet, s: Session) => !x.na && (!x.form || formEnabled(s.print.forms, x.form, s.tree));
/** 表示条件の説明 */
const condText = (x: Sheet) => x.cond ?? (x.form ? formCond(x.form).label : '');

/** 明細入力の列と初期データ（num＝金額の列） */
const KURIIRE_COLS = ['繰入元の区分', '繰入先の区分', '繰入金の財源', '金額', '使用目的等'];
/** ⑤⑭ 貸付金（借入金）残高明細書（確認メモ #515・#516）。
 *  明細の種類ごとに 貸付元の区分・借入先の区分・前年度末残高・使用目的等 を入れる。区分は明細の種類に合わせて事業区分・拠点区分・サービス区分から選ぶ。
 *  当期の増加額・減少額は伝票から集計する（プロトタイプでは 0） */
type KashiKind = '事業区分' | '拠点区分' | 'サービス区分';
const KASHI_GROUPS: Record<string, { name: string; kind: KashiKind }[]> = {
  d5: [{ name: '事業区分間の短期明細', kind: '事業区分' }, { name: '事業区分間の長期明細', kind: '事業区分' }, { name: '拠点区分間の短期明細', kind: '拠点区分' }, { name: '拠点区分間の長期明細', kind: '拠点区分' }],
  d14: [{ name: 'サービス区分間の短期明細', kind: 'サービス区分' }, { name: 'サービス区分間の長期明細', kind: 'サービス区分' }],
};
/** 入力の列（先頭は明細の種類） */
const KASHI_IN_COLS = ['明細の種類', '貸付元の区分', '借入先の区分', '前年度末残高', '使用目的等'];
/** 印刷の列 */
const KASHI_COLS = ['明細の種類', '貸付元の区分', '借入先の区分', '前年度末残高', '当期増加額', '当期減少額', '期末残高', '使用目的等'];
const DETAILS: Record<string, { cols: string[]; num: number[]; rows: string[][]; hint?: string; /** 一覧から選ぶ列（列の番号 → 選択肢） */ choices?: Record<number, string[]> }> = {
  // 借入金明細書：行は科目に結び付く（先頭の列＝科目）。入力は KariireDetail（確認メモ #394）
  d1: { cols: KARIIRE_COLS, num: KARIIRE_NUM, rows: KARIIRE_ROWS },
  // 寄附金収益明細書：明細は1件ずつ縦に並べる（件数の列はなし）。拠点区分ごとの内訳は「入力区分」（確認メモ #419）。
  //   伝票入力の明細書への登録画面で「登録する」にした金額が、ここに1件ずつ追加される。印刷では寄附者の属性と区分ごとにまとめて件数を数える
  d2: { cols: ['受領年月日', '寄附者の属性', '区分', '寄附金額', 'うち基本金組入額', '入力区分'], num: [3, 4], choices: { 1: DONOR_ATTRS, 2: DONATION_KINDS }, rows: [
    ['令和8年5月10日', '利用者の家族', '経常', '50000', '0', '002 保育事業'], ['令和8年6月14日', '利用者の家族', '経常', '50000', '0', '002 保育事業'], ['令和8年7月12日', '利用者の家族', '経常', '50000', '0', '002 保育事業'],
    ['令和8年8月3日', '法人の役職員', '施設', '500000', '500000', '002 保育事業']], hint: '伝票入力で寄附金の伝票を登録し、明細書への登録画面で「登録する」を選んだ金額は、ここに1件ずつ追加されます。' },
  // 補助金事業等収益明細書：伝票登録時に入力した明細データ。設定・編集の見た目は集計方法で変える（確認メモ #524。HojoDetail）
  d3: { cols: HOJO_COLS, num: HOJO_NUM, rows: HOJO_SAMPLE },
  d4: { cols: KURIIRE_COLS, num: [3], rows: [['チャイルド保育園', '本部', '委託費収入', '1200000', '本部経費']] },
  d5: { cols: KASHI_IN_COLS, num: [3], rows: [['拠点区分間の短期明細', '本部', 'チャイルド保育園', '500000', '運転資金']] },
  d6: { cols: ['区分', '前期末残高', '当期組入額', '当期取崩額', '当期末残高'], num: [1, 2, 3, 4], rows: [['第1号基本金', '25800000', '0', '0', '25800000'], ['第2号基本金', '0', '0', '0', '0'], ['第3号基本金', '0', '0', '0', '0']], hint: '組入・取崩が発生していなくても印刷する場合は、印刷の詳細設定で指定します。' },
  d7: { cols: ['区分並びに積立・取崩の事由', '補助金の種類', '前期繰越額', '当期積立額', '当期取崩額', '当期末残高'], num: [2, 3, 4, 5], rows: [['園舎建設', '国庫補助金', '8400000', '0', '420000', '7980000']] },
  d9: { cols: ['科目', '期首残高', '当期増加額', '当期減少額（目的使用）', '当期減少額（その他）', '期末残高'], num: [1, 2, 3, 4, 5], rows: [['賞与引当金', '1500000', '1693000', '1500000', '0', '1693000'], ['退職給付引当金', '0', '0', '0', '0', '0']] },
  d12: { cols: ['積立金・積立資産の名称', '前期末残高', '当期増加額', '当期減少額', '当期末残高', '摘要'], num: [1, 2, 3, 4], rows: [['施設整備等積立金／積立資産', '0', '0', '0', '0', ''], ['人件費積立金／積立資産', '0', '0', '0', '0', '']] },
  d13: { cols: KURIIRE_COLS, num: [3], rows: [['保育事業', '子育て支援', '委託費収入', '300000', '事業費の補填']] },
  d14: { cols: KASHI_IN_COLS, num: [3], rows: [['サービス区分間の短期明細', '保育事業', '子育て支援', '200000', '運転資金']] },
};

/** 寄附金収益明細書の印刷：寄附者の属性と区分ごとにまとめ、件数・寄附金額・うち基本金組入額を集計する（明細は1件ずつ入力。確認メモ #419） */
function donationTable(list: string[][]): TableData {
  const map = new Map<string, { attr: string; kind: string; n: number; amt: number; kihon: number; divs: string[] }>();
  list.forEach((r) => {
    const key = r[1] + '|' + r[2];
    const g = map.get(key) ?? { attr: r[1], kind: r[2], n: 0, amt: 0, kihon: 0, divs: [] };
    g.n += 1; g.amt += toInt(r[3] ?? ''); g.kihon += toInt(r[4] ?? ''); if (r[5] && !g.divs.includes(r[5])) g.divs.push(r[5]);
    map.set(key, g);
  });
  return { header: ['寄附者の属性', '区分', '件数', '寄附金額', 'うち基本金組入額', '入力区分'], rows: [...map.values()].map((g) => [g.attr, g.kind, g.n, g.amt, g.kihon, g.divs.join('・')]) };
}

const INVENTORY_TABS = ['流動資産', '固定資産（基本財産）', '固定資産（その他の固定資産）', '流動負債', '固定負債'];
const INVENTORY_DEFAULT: Record<string, string[][]> = {
  流動資産: [['現金預金', '現金手許有高', '44,200'], ['現金預金', '普通預金 みどり銀行本店', '8,610,000'], ['現金預金', '当座預金 みどり銀行本店', '468,100'], ['事業未収金', '8月分委託費', '1,200,000']],
  '固定資産（基本財産）': [['土地', '○○市○○町1-1　320㎡', '22,000,000'], ['建物', '園舎 鉄筋コンクリート造2階建', '15,300,000']],
  '固定資産（その他の固定資産）': [['器具及び備品', '遊具・厨房設備ほか', '1,750,000'], ['ソフトウェア', '会計システム', '340,000']],
  流動負債: [['事業未払金', '8月分給食材料費ほか', '400,000'], ['職員預り金', '社会保険料・税', '250,000']],
  固定負債: [],
};
/** 財産目録の行の種類（確認メモ #487。現行の行追加で選ぶ種類） */
type InvKind = '空白行' | '通常行' | '通常行【勘定科目指定】' | '通常行【固定資産指定】' | '小計行' | '合計行';
const INV_KINDS: { kind: InvKind; note: string }[] = [
  { kind: '空白行', note: '名称のみを印字する行' },
  { kind: '通常行', note: '手入力、または会計の金額を参照する行' },
  { kind: '通常行【勘定科目指定】', note: '減価償却の金額を参照する行（会計の科目を指定して集計）' },
  { kind: '通常行【固定資産指定】', note: '減価償却の金額を参照する行（減価の資産コードを指定して集計）' },
  { kind: '小計行', note: '指定した通常行の小計額を計算する行' },
  { kind: '合計行', note: '流動資産合計・資産合計など、合計の種類を選んで計算する行' },
];
/** 金額を持つ通常の行（小計・合計の対象） */
const NORMAL_KINDS: InvKind[] = ['通常行', '通常行【勘定科目指定】', '通常行【固定資産指定】'];
/** 合計行の種類（確認メモ #521） */
const TOTAL_KINDS = ['流動資産合計', '基本財産合計', 'その他の固定資産合計', '固定資産合計', '資産合計', '流動負債合計', '固定負債合計', '負債合計', '差引純資産'] as const;
type TotalKind = (typeof TOTAL_KINDS)[number];
/** 合計の種類ごとに、足すタブと引くタブ */
const TOTAL_DEF: Record<TotalKind, [string[], string[]]> = {
  流動資産合計: [[INVENTORY_TABS[0]], []], 基本財産合計: [[INVENTORY_TABS[1]], []], その他の固定資産合計: [[INVENTORY_TABS[2]], []],
  固定資産合計: [INVENTORY_TABS.slice(1, 3), []], 資産合計: [INVENTORY_TABS.slice(0, 3), []],
  流動負債合計: [[INVENTORY_TABS[3]], []], 固定負債合計: [[INVENTORY_TABS[4]], []], 負債合計: [INVENTORY_TABS.slice(3), []],
  差引純資産: [INVENTORY_TABS.slice(0, 3), INVENTORY_TABS.slice(3)],
};
/** タブで合計行を足したときの既定の種類 */
const TAB_TOTAL: Record<string, TotalKind> = { [INVENTORY_TABS[0]]: '流動資産合計', [INVENTORY_TABS[1]]: '基本財産合計', [INVENTORY_TABS[2]]: 'その他の固定資産合計', [INVENTORY_TABS[3]]: '流動負債合計', [INVENTORY_TABS[4]]: '固定負債合計' };
/** 固定資産のタブ（建物の取得年度、取得価額・減価償却累計額の印刷。確認メモ #519・#520） */
const FIXED_TABS = INVENTORY_TABS.slice(1, 3);
/** 取得価額・減価償却累計額の金額の取り方（通常行） */
interface InvAmt { src: '手入力' | '会計'; amount: string; acct?: string }
/** 財産目録の1行。refs は 固定資産指定＝資産コード、小計行＝行の id */
interface InvRow { id: string; kind: InvKind; name: string; place: string; amount: string; src?: '手入力' | '会計'; acct?: string; refs?: string[];
  /** 建物である。チェックしたときだけ取得年度を入れる（確認メモ #519） */ building?: boolean; year?: string;
  /** 取得価額・減価償却累計額を印刷する。通常行は金額の取り方をそれぞれ指定する（確認メモ #520） */ costPrint?: boolean; cost?: InvAmt; accum?: InvAmt;
  /** 合計行に加算する。省略時は通常行は加算し、小計行は加算しない（確認メモ #521） */ sum?: boolean;
  /** 合計行の種類（確認メモ #521） */ total?: TotalKind }
let invSeq = 0;
const newInvId = () => 'r' + Date.now().toString(36) + (invSeq++);
const toInvRow = (r: string[], id: string): InvRow => ({ id, kind: '通常行', name: String(r[0] ?? ''), place: String(r[1] ?? ''), amount: String(r[2] ?? ''), src: '手入力' });
const normAmt = (x: unknown): InvAmt | undefined => { if (!x || typeof x !== 'object') return undefined; const o = x as Partial<InvAmt>; return { src: o.src === '会計' ? '会計' : '手入力', amount: String(o.amount ?? ''), acct: o.acct ? String(o.acct) : undefined }; };
/** 読み込んだ行（以前の [科目, 場所, 金額] の形にも対応） */
const normInvRow = (x: unknown): InvRow | null => {
  if (Array.isArray(x)) return toInvRow(x.map(String), newInvId());
  if (!x || typeof x !== 'object') return null;
  const o = x as Partial<InvRow>;
  const kind = INV_KINDS.some((k) => k.kind === o.kind) ? (o.kind as InvKind) : '通常行';
  return { id: String(o.id ?? newInvId()), kind, name: String(o.name ?? ''), place: String(o.place ?? ''), amount: String(o.amount ?? ''), src: o.src === '会計' ? '会計' : '手入力', acct: o.acct ? String(o.acct) : undefined, refs: Array.isArray(o.refs) ? o.refs.map(String) : undefined,
    building: !!o.building, year: o.year ? String(o.year) : undefined, costPrint: !!o.costPrint, cost: normAmt(o.cost), accum: normAmt(o.accum), sum: typeof o.sum === 'boolean' ? o.sum : undefined, total: TOTAL_KINDS.includes(o.total as TotalKind) ? o.total : undefined };
};
/** 既定の行設定（貸借対照表の科目から作成。減価償却の金額を参照する行・小計行の見本を含む） */
const cloneInv = (): Record<string, InvRow[]> => {
  const out: Record<string, InvRow[]> = {};
  INVENTORY_TABS.forEach((t, ti) => { out[t] = (INVENTORY_DEFAULT[t] ?? []).map((r, i) => toInvRow(r, `d${ti}-${i}`)); });
  out['固定資産（基本財産）'] = [
    { id: 'd1-0', kind: '通常行【固定資産指定】', name: '土地', place: '○○市○○町1-1　320㎡', amount: '', refs: ['10004'] },
    { id: 'd1-1', kind: '通常行【勘定科目指定】', name: '建物', place: '園舎 鉄筋コンクリート造2階建', amount: '', acct: '建物　－基本財産－' },
  ];
  out['固定資産（その他の固定資産）'] = [
    { id: 'd2-0', kind: '通常行【勘定科目指定】', name: '構築物', place: '門扉・フェンスほか', amount: '', acct: '構築物' },
    { id: 'd2-1', kind: '通常行【勘定科目指定】', name: '器具及び備品', place: '遊具・厨房設備ほか', amount: '', acct: '器具及び備品' },
    { id: 'd2-2', kind: '小計行', name: '有形固定資産 小計', place: '', amount: '', refs: ['d2-0', 'd2-1'] },
    { id: 'd2-3', kind: '通常行', name: 'ソフトウェア', place: '会計システム', amount: '340,000', src: '手入力' },
  ];
  return out;
};
/** 財産目録の表は列が多いので、セルの余白を詰める */
const TDI = { ...TD, padding: '4px 6px' };
const THI = { ...TH, padding: '6px 6px' };
const NUMI = { ...NUM, padding: '4px 6px' };
/** 減価償却の資産から集計する科目 */
const DEP_ACCOUNTS = [...new Set(DEP_ASSETS.map((a) => a.account))];
/** 会計の金額を参照する科目（貸借対照表の科目） */
const INV_ACCTS = [...ACCOUNTS.filter((g) => ['現金及び預金', '事業未収金', '固定資産'].includes(g.group)).flatMap((g) => g.items), '事業未払金', '職員預り金', '短期運営資金借入金', '設備資金借入金', '長期運営資金借入金', '賞与引当金', '退職給付引当金'];
/** 会計の残高（見本：科目名から決まる金額） */
const acctSample = (name: string) => { let h = 0; for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 1000003; return (10 + (h % 90)) * 10000; };
/** 行の金額（空白行は null） */
const invAmountOf = (r: InvRow, list: InvRow[], all: Record<string, InvRow[]> = {}): number | null => {
  switch (r.kind) {
    case '空白行': return null;
    case '通常行': return r.src === '会計' ? (r.acct ? acctSample(r.acct) : 0) : toInt(r.amount);
    case '通常行【勘定科目指定】': return DEP_ASSETS.filter((a) => a.account === r.acct).reduce((n, a) => n + a.book, 0);
    case '通常行【固定資産指定】': return DEP_ASSETS.filter((a) => (r.refs ?? []).includes(a.code)).reduce((n, a) => n + a.book, 0);
    case '小計行': return list.filter((x) => (r.refs ?? []).includes(x.id) && NORMAL_KINDS.includes(x.kind)).reduce((n, x) => n + (invAmountOf(x, list) ?? 0), 0);
    case '合計行': return totalAmount(r.total ?? '資産合計', all);
  }
};
/** 合計行に加算する行か（確認メモ #521） */
const addsToTotal = (r: InvRow) => (NORMAL_KINDS.includes(r.kind) || r.kind === '小計行') && (r.sum ?? r.kind !== '小計行');
const tabSum = (t: string, all: Record<string, InvRow[]>) => { const list = all[t] ?? []; return list.filter(addsToTotal).reduce((n, x) => n + (invAmountOf(x, list, all) ?? 0), 0); };
/** 合計の種類ごとの金額：各タブの「合計行に加算する」行を足す */
const totalAmount = (k: TotalKind, all: Record<string, InvRow[]>) => { const [plus, minus] = TOTAL_DEF[k]; return plus.reduce((n, t) => n + tabSum(t, all), 0) - minus.reduce((n, t) => n + tabSum(t, all), 0); };
/** 減価償却累計額の科目（通常行で会計の金額を参照するとき） */
const ACCUM_ACCTS = ['建物減価償却累計額', '構築物減価償却累計額', '器具及び備品減価償却累計額', 'ソフトウェア償却累計額'];
const amtOf = (a: InvAmt | undefined) => (!a ? 0 : a.src === '会計' ? (a.acct ? acctSample(a.acct) : 0) : toInt(a.amount));
/** 取得価額と減価償却累計額（印刷するときだけ。勘定科目指定・固定資産指定は減価償却の資産から集計する。確認メモ #520） */
const costOf = (r: InvRow): { cost: number; accum: number } | null => {
  if (!r.costPrint) return null;
  if (r.kind === '通常行') return { cost: amtOf(r.cost), accum: amtOf(r.accum) };
  const list = r.kind === '通常行【勘定科目指定】' ? DEP_ASSETS.filter((a) => a.account === r.acct) : r.kind === '通常行【固定資産指定】' ? DEP_ASSETS.filter((a) => (r.refs ?? []).includes(a.code)) : null;
  if (!list) return null;
  const cost = list.reduce((n, a) => n + a.cost, 0);
  return { cost, accum: cost - list.reduce((n, a) => n + a.book, 0) };
};

const NOTE_DEFAULT = `1. 継続事業の前提に関する注記
　該当なし。
2. 重要な会計方針
（1）有価証券の評価基準及び評価方法　満期保有目的の債券等：償却原価法（定額法）
（2）固定資産の減価償却の方法　建物・器具及び備品：定額法
（3）引当金の計上基準　賞与引当金：職員に対する賞与の支給に備えるため、支給見込額のうち当期に帰属する額を計上。
3. 重要な会計方針の変更
　該当なし。
4. 法人で採用する退職給付制度
　独立行政法人福祉医療機構の社会福祉施設職員等退職手当共済制度を採用している。
5. 法人が作成する計算書類と拠点区分、サービス区分
　当法人の作成する計算書類は以下のとおりになっている。
（1）法人全体の計算書類（会計基準省令第1号第1様式、第2号第1様式、第3号第1様式）
（2）事業区分別内訳表（会計基準省令第1号第2様式、第2号第2様式、第3号第2様式）
6. 基本財産の増減の内容及び金額
　基本財産の増減の内容及び金額は以下のとおりである。
@@表1@@`;
const NOTE_BASE_DEFAULT = `1. 重要な会計方針
（1）固定資産の減価償却の方法　建物・器具及び備品：定額法
（2）引当金の計上基準　賞与引当金：支給見込額のうち当期に帰属する額を計上。
2. 重要な会計方針の変更
　該当なし。
3. 採用する退職給付制度
　社会福祉施設職員等退職手当共済制度を採用している。
4. 拠点が作成する計算書類とサービス区分
　チャイルド保育園拠点の計算書類は、保育事業・一時預かり・子育て支援のサービス区分ごとに作成している。
5. 基本財産の増減の内容及び金額
　基本財産の増減の内容及び金額は以下のとおりである。
@@表1@@`;
/** 注記の表の初期値（表1.基本財産の増減。金額は会計データから集計する） */
const NOTE_TABLES_DEFAULT = (): NoteTables => {
  const amt = (accts: string[], amtKind: string) => ({ accts, amtKind, minus: false, add: '0' });
  const row = (label: string, a: string[]) => ({ kind: '通常行' as const, label, amounts: [amt(a, '前年度決算額'), amt(a, '増加'), amt(a, '減少'), amt(a, '当年度決算額')] });
  return { 1: [row('土地', ['土地']), row('建物', ['建物']), { kind: '合計行', label: '合計' }] };
};

const downloadJson = (name: string, obj: unknown) => {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
};
/** 「保存」で確定する編集内容（キャンセルで戻す対象）。印刷書式はダイアログの保存で確定するので含めない */
interface Draft { rows: Record<string, string[][]>; notes: Record<string, string>; /** 注記の表（注記ごと・表ごと。確認メモ #390） */ tables: Record<string, NoteTables>; inv: Record<string, InvRow[]>; /** 積立金・積立資産明細書の科目ごとの摘要（確認メモ #489） */ tsumiNote: Record<string, string> }
const cloneDraft = (d: Draft): Draft => JSON.parse(JSON.stringify(d));
const stamp = () => { const d = new Date(); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`; };

export function AppendixPrintPage({ variant, accent, onNavigate, embedded }: { variant: 'form' | 'sheet'; accent: string; /** メニュー項目名で別画面へ移動（決算附属明細書設定へのリンクに使用） */ onNavigate?: (label: string) => void; /** 帳票の印刷の中区分「別紙」として、画面の枠（SettingsShell）なしで描く */ embedded?: boolean }) {
  const s = useSession();
  const toast = useToast();
  // 選んでいる帳票と「設定・編集／印刷」はブラウザのタブの間だけ覚える（決算附属明細書設定へ移って戻ったときに、同じ帳票を開いたままにする。確認メモ #392）
  const remembered = (k: string, d: string) => { try { return sessionStorage.getItem('proto-appendix:' + k) ?? d; } catch { return d; } };
  const remember = (k: string, v: string) => { try { sessionStorage.setItem('proto-appendix:' + k, v); } catch { /* ignore */ } };
  const [cur, setCurRaw] = useState(() => remembered('cur', 'note-corp'));
  const setCur = (v: string) => { setCurRaw(v); remember('cur', v); };
  // 開いているタブ（出力先／詳細設定／設定・編集）。以前の「印刷」は出力先として開く
  const [mode, setModeRaw] = useState(() => { const m = remembered('mode', '出力先'); return m === '印刷' ? '出力先' : m; });
  const setMode = (v: string) => { setModeRaw(v); remember('mode', v); };
  const [hideNa, setHideNa] = useState(true);
  /** 就労支援・授産（⑮〜⑲）：条件を満たしたときの画面を見本として表示する（確認メモ #360） */
  const [peek, setPeek] = useState(false);
  const shown = (x: Sheet) => !hideNa || sheetOk(x, s);
  const [rows, setRows] = useState<Record<string, string[][]>>(() => {
    const base: Record<string, string[][]> = Object.fromEntries(Object.entries(DETAILS).map(([k, v]) => [k, v.rows.map((r) => [...r])]));
    // 伝票入力の明細書への登録画面で登録した寄附金（確認メモ #419）
    base.d2 = [...base.d2, ...getDonations().map((d) => [d.date, d.attr, d.kind, String(d.amount), String(d.kihon), d.division])];
    // 伝票入力の明細書への登録画面で登録した国庫補助金等特別積立金（確認メモ #501）
    // 伝票入力の明細書への登録画面で登録した補助金（確認メモ #524）。d3k は科目による集計の「金額集計用の設定」
    base.d3 = [...base.d3, ...getHojo().map(hojoToCells)];
    base.d3k = [];
    base.d7 = [...base.d7, ...getKokko().map((k) => [k.reason, k.kind, '0', String(k.add), String(k.take), String(k.add - k.take)])];
    return base;
  });
  const [notes, setNotes] = useState<Record<string, string>>({ 'note-corp': NOTE_DEFAULT, 'note-base': NOTE_BASE_DEFAULT });
  const [inv, setInv] = useState<Record<string, InvRow[]>>(cloneInv);
  const [invTab, setInvTab] = useState(INVENTORY_TABS[0]);
  const [invSel, setInvSel] = useState<number | null>(null);
  const [tsumiNote, setTsumiNote] = useState<Record<string, string>>({});
  /** 財産目録：行を足すときの種類の選択（at＝入れる位置）／金額の指定（資産・行・種類を選ぶ） */
  const [invAdd, setInvAdd] = useState<{ at: number; kind: InvKind } | null>(null);
  const [invPick, setInvPick] = useState<{ id: string; sel: string[] } | null>(null);
  // 注記の表（確認メモ #390）：pickOpen＝挿入する表の選択画面、tablesOpen＝注記表 設定画面（開く表の番号）
  const [tables, setTables] = useState<Record<string, NoteTables>>(() => ({ 'note-corp': NOTE_TABLES_DEFAULT(), 'note-base': NOTE_TABLES_DEFAULT() }));
  const [pickOpen, setPickOpen] = useState(false);
  const [tablesOpen, setTablesOpen] = useState<number | null>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const [load, setLoad] = useState<'inv' | 'note' | null>(null);
  const [ask, setAsk] = useState<{ msg: string; ok: string; run: () => void } | null>(null);
  const [exp, setExp] = useState<ExportSpec | null>(null);
  const [preview, setPreview] = useState<{ title: string; opts: { from: string; to: string; output: string; hideZero?: boolean } } | null>(null);
  /** 最後に保存した内容。「保存」で更新し、「キャンセル」でここへ戻す */
  const draft: Draft = { rows, notes, tables, inv, tsumiNote };
  const [saved, setSaved] = useState<Draft>(() => cloneDraft(draft));
  /** 帳票ごとの編集内容（確認メモ #512） */
  const partOf = (d: Draft, x: Sheet): unknown => (x.editor === 'note' ? [d.notes[x.id], d.tables[x.id]] : x.editor === 'inventory' ? d.inv : x.editor === 'tsumi' ? d.tsumiNote : x.id === 'd3' ? [d.rows.d3, d.rows.d3k] : x.editor === 'detail' || x.editor === 'kashi' ? d.rows[x.id] : null);
  /** base の、帳票 x の部分だけを from の内容にする */
  const withPart = (base: Draft, from: Draft, x: Sheet): Draft => {
    const n = cloneDraft(base), f = cloneDraft(from);
    if (x.editor === 'note') { n.notes[x.id] = f.notes[x.id]; n.tables[x.id] = f.tables[x.id]; }
    else if (x.editor === 'inventory') n.inv = f.inv;
    else if (x.editor === 'tsumi') n.tsumiNote = f.tsumiNote;
    else if (x.editor === 'detail' || x.editor === 'kashi') { n.rows[x.id] = f.rows[x.id]; if (x.id === 'd3') n.rows.d3k = f.rows.d3k; }
    return n;
  };
  const sheetDirty = (x: Sheet) => JSON.stringify(partOf(draft, x)) !== JSON.stringify(partOf(saved, x));
  /** 貸付元と借入先に同じ区分を選んだ行がある */
  const kashiSame = (x: Sheet) => x.editor === 'kashi' && (rows[x.id] ?? []).some((r) => !!r[1] && r[1] === r[2]);
  const saveSheet = (x: Sheet) => {
    if (kashiSame(x)) { toast.show('貸付元の区分と借入先の区分に同じ区分は選べません'); return; }
    setSaved(withPart(saved, draft, x)); toast.show(`${x.name}を保存しました`);
  };
  const cancelSheet = (x: Sheet) => { const n = withPart(draft, saved, x); setRows(n.rows); setNotes(n.notes); setTables(n.tables); setInv(n.inv); setTsumiNote(n.tsumiNote); setInvSel(null); toast.show('変更を取り消しました'); };
  /** ⑤⑭ で選べる区分。サービス区分は起動中の区分が属する拠点区分の中（拠点区分より上で起動中なら全体）から選ぶ */
  const kashiChoices = (kind: KashiKind): string[] => {
    const all = flattenDivisions(s.tree);
    let base = s.tree;
    if (kind === 'サービス区分') {
      const me = all.find((x) => divisionLabel(x.node) === s.division || x.node.name === s.division);
      const kyoten = me && all.find((x) => x.node.kind === '拠点区分' && me.path.includes(x.node.name));
      if (kyoten) base = kyoten.node;
    }
    return flattenDivisions(base).filter((x) => x.node.kind === kind).map((x) => x.node.name);
  };

  const sheet = SHEETS.find((x) => x.id === cur && shown(x)) ?? SHEETS.find(shown) ?? SHEETS[0];
  /** 本文のカーソル位置に表の目印を入れる（行の途中なら前後で改行する） */
  const insertTable = (no: number) => {
    const ta = noteRef.current; const text = notes[sheet.id] ?? '';
    const at = ta ? ta.selectionStart : text.length;
    const before = text.slice(0, at), after = text.slice(at);
    const mark = (before && !before.endsWith('\n') ? '\n' : '') + noteMarker(no) + (after && !after.startsWith('\n') ? '\n' : '');
    setNotes({ ...notes, [sheet.id]: before + mark + after });
    setPickOpen(false);
    toast.show(`表${no}.${NOTE_TABLE_DEFS[no - 1].name} の目印を本文に入れました`);
    requestAnimationFrame(() => { if (ta) { ta.focus(); const p = before.length + mark.length; ta.setSelectionRange(p, p); } });
  };
  /** 引当金明細書：決算附属明細書設定で選んだ科目を行にする（金額は科目ごとに覚える。確認メモ #495） */
  const hikiRowsOf = (list: string[][]) => stmtAccounts(s, 'hikiate').map((a) => list.find((r) => r[0] === a) ?? [a, '0', '0', '0', '0', '0']);
  /** 積立金・積立資産明細書：決算附属明細書設定で選んだ科目（確認メモ #489） */
  const tsumiList = [...stmtAccounts(s, 'tsumi/kin').map((name) => ({ side: '積立金', name })), ...stmtAccounts(s, 'tsumi/shisan').map((name) => ({ side: '積立資産', name }))];
  const def = DETAILS[sheet.id];
  const myRows = sheet.id === 'd9' ? hikiRowsOf(rows.d9 ?? []) : rows[sheet.id] ?? [];
  const invRows = inv[invTab] ?? [];
  const fixedTab = FIXED_TABS.includes(invTab);
  /** 財産目録の表の列の数 */
  const cols = 7;
  const setInvRows = (list: InvRow[]) => setInv((v) => ({ ...v, [invTab]: list }));
  const setInvRow = (id: string, p: Partial<InvRow>) => setInvRows(invRows.map((r) => (r.id === id ? { ...r, ...p } : r)));
  const pick = (id: string) => { setCur(id); setMode('出力先'); setInvSel(null); setPeek(false); };
  // この画面を開いたままお気に入り帳票の別紙を選んだとき
  const pickRef = useRef(pick);
  pickRef.current = pick;
  useEffect(() => {
    const h = (e: Event) => { const id = (e as CustomEvent<string>).detail; if (SHEETS.some((x) => x.id === id)) pickRef.current(id); };
    window.addEventListener(APPENDIX_OPEN_EVENT, h);
    return () => window.removeEventListener(APPENDIX_OPEN_EVENT, h);
  }, []);
  const favs = s.favReports ?? [];
  const toggleFav = (fid: string) => setSession({ favReports: favs.includes(fid) ? favs.filter((x) => x !== fid) : [...favs, fid] });
  const goSettings = () => { if (onNavigate) onNavigate('決算附属明細書'); else toast.show(`科目の設定は「各種設定 ＞ ${displayName('決算附属明細書')}」で行います`); };

  /** 印刷に使う表データ */
  const tableOf = (x: Sheet): TableData | undefined => {
    if (x.id === 'd1') return kariireTable(rows.d1 ?? [], s.kariireAccts ?? []);
    if (x.id === 'd2') return donationTable(rows.d2 ?? []);
    if (x.id === 'd3') { const h = getHojoConf(); return hojoTable(h.method, rows.d3 ?? [], hojoConfRows(h.kubuns, rows.d3k ?? [])); }
    // ④⑥⑬：伝票登録時に入力した明細データ（この画面では編集しない。確認メモ #461・#488・#500）
    if (x.source === STMT_SOURCE && DETAILS[x.id]) { const d = DETAILS[x.id]; return { header: d.cols, rows: (rows[x.id] ?? d.rows).map((r) => r.map((c, i) => (d.num.includes(i) ? toInt(c) : c))) }; }
    if (x.id === 'd9') { const d = DETAILS.d9; return { header: d.cols, rows: hikiRowsOf(rows.d9 ?? []).map((r) => r.map((c, i) => (d.num.includes(i) ? toInt(c) : c))) }; }
    if (x.editor === 'tsumi') return { header: DETAILS.d12.cols, rows: tsumiList.map((t) => [t.name, 0, 0, 0, 0, tsumiNote[t.name] ?? '']) };
    if (x.editor === 'kashi') return { header: KASHI_COLS, rows: (rows[x.id] ?? []).map((r) => { const p = toInt(r[3] ?? ''); return [r[0], r[1], r[2], p, 0, 0, p, r[4] ?? '']; }) };
    if (x.editor === 'detail') { const d = DETAILS[x.id]; return { header: d.cols, rows: (rows[x.id] ?? []).map((r) => r.map((c, i) => (d.num.includes(i) ? toInt(c) : c))) }; }
    if (x.editor === 'inventory') {
      // 合計行で作っていない合計（資産合計・負債合計・差引純資産）は末尾に足す
      const used = new Set(Object.values(inv).flat().filter((r) => r.kind === '合計行').map((r) => r.total));
      const tail = (['資産合計', '負債合計', '差引純資産'] as TotalKind[]).filter((k) => !used.has(k)).map((k): (string | number)[] => [k, '', '', '', '', '', totalAmount(k, inv)]);
      return { header: ['区分', '貸借対照表科目', '場所・物量等', '取得年度', '取得価額', '減価償却累計額', '金額'], rows: [...INVENTORY_TABS.flatMap((t) => (inv[t] ?? []).map((r): (string | number)[] => { const a = invAmountOf(r, inv[t] ?? [], inv); const c = FIXED_TABS.includes(t) ? costOf(r) : null; return [t, r.name, r.place, FIXED_TABS.includes(t) && r.building ? r.year ?? '' : '', c ? c.cost : '', c ? c.accum : '', a ?? '']; })), ...tail] };
    }
    if (x.editor === 'note') return { header: [x.name], rows: (notes[x.id] ?? '').split('\n').map((l) => [l.replace(/@@表(\d)@@/g, (_, n) => `［表${n}.${NOTE_TABLE_DEFS[Number(n) - 1]?.name ?? ''}］`)]) };
    return undefined;
  };
  // 詳細設定は現行の各明細書の画面に合わせる（確認メモ #238）
  const reportOf = (x: Sheet): ReportDef => ({
    id: 'appendix:' + x.id, name: x.group === '附属明細書' ? `${x.name}（別紙3${x.no}）` : x.name, cat: '別紙', sub: x.group, common: x.common, title: x.name,
    ...appendixSpec(x.id),
  });

  /* ---- 設定ファイル（財産目録の行設定／注記） ---- */
  const saveFile = (kind: 'inv' | 'note') => {
    if (kind === 'inv') { downloadJson(`財産目録行設定_${stamp()}.json`, { type: 'chappy-inventory', savedAt: new Date().toISOString(), rows: inv }); toast.show('財産目録の行設定を保存しました'); }
    else { downloadJson(`注記_${stamp()}.json`, { type: 'chappy-note', savedAt: new Date().toISOString(), noteKind: sheet.name, note: notes[sheet.id] ?? '', tables: tables[sheet.id] ?? {} }); toast.show('注記および表を保存しました'); }
  };
  const applyLoaded = (obj: unknown, label: string) => {
    const o = (obj ?? {}) as Record<string, unknown>;
    if (load === 'inv') {
      const r0 = o.rows as Record<string, unknown> | undefined;
      if (!r0 || typeof r0 !== 'object') return toast.show('財産目録の行設定ファイルではありません');
      const next: Record<string, InvRow[]> = {};
      INVENTORY_TABS.forEach((t) => { const r = r0[t]; next[t] = Array.isArray(r) ? r.map(normInvRow).filter((x): x is InvRow => !!x).map((x) => (x.kind === '合計行' && !x.total ? { ...x, total: TAB_TOTAL[t] } : x)) : []; });
      setInv(next); setInvSel(null); toast.show(`${label} から財産目録の行設定を読み込みました（${Object.values(next).reduce((a, r) => a + r.length, 0)} 行）`);
    } else {
      if (typeof o.note !== 'string') return toast.show('注記の設定ファイルではありません');
      setNotes((n) => ({ ...n, [sheet.id]: o.note as string }));
      if (o.tables && typeof o.tables === 'object') setTables((t) => ({ ...t, [sheet.id]: o.tables as NoteTables }));
      toast.show(`${label} から注記および表を読み込みました`);
    }
    setLoad(null);
  };
  const onFile = (f: File | undefined) => { if (!f) return; f.text().then((t) => { try { applyLoaded(JSON.parse(t), f.name); } catch { toast.show('JSON として読み込めませんでした'); } }); };
  const loadSample = () => {
    if (load === 'inv') { const base = cloneInv(); applyLoaded({ rows: { ...base, 流動資産: [...base.流動資産, toInvRow(['立替金', '職員立替分', '12,000'], newInvId())], 固定負債: [toInvRow(['設備資金借入金', '○○銀行（園舎改修）', '3,000,000'], newInvId())] } }, 'サンプル'); }
    else applyLoaded({ note: (sheet.id === 'note-base' ? NOTE_BASE_DEFAULT : NOTE_DEFAULT) + '\n7. 担保に供している資産\n　該当なし。\n8. 満期保有目的の債券の内訳並びに帳簿価額、時価及び評価損益\n　該当なし。' }, 'サンプル');
  };
  const moveInv = (dir: -1 | 1) => { if (invSel == null) return; const j = invSel + dir; if (j < 0 || j >= invRows.length) return; const n = [...invRows]; [n[invSel], n[j]] = [n[j], n[invSel]]; setInv({ ...inv, [invTab]: n }); setInvSel(j); };
  const setCell = (ri: number, ci: number, v: string) => setRows((d) => ({ ...d, [sheet.id]: (d[sheet.id] ?? []).map((r, i) => (i === ri ? r.map((c, k) => (k === ci ? v : c)) : r)) }));

  const peeking = peek && !!sheet.na;
  const canPrint = sheetOk(sheet, s) || peeking;
  const tag = (label: string, bg: string, fg: string): ReactNode => <span style={{ fontSize: 12, fontWeight: 800, padding: '2px 8px', borderRadius: 8, background: bg, color: fg, whiteSpace: 'nowrap' }}>{label}</span>;

  const body = (
    <>
      <ToastView msg={toast.msg} />
      <div style={{ display: 'grid', gridTemplateColumns: '300px minmax(0,1fr)', minHeight: 520, alignItems: 'start' }}>
        {/* 左：別紙の一覧 */}
        <nav aria-label="別紙の一覧" style={{ borderRight: '1px solid #eef2f5', padding: 10, maxHeight: 'calc(100vh - 220px)', overflow: 'auto', alignSelf: 'stretch' }}>
          <style>{STAR_CSS}</style>
          {GROUPS.map((g) => {
            const items = SHEETS.filter((x) => x.group === g && shown(x));
            return (
              <div key={g} style={{ marginBottom: 10 }}>
                <div data-print-subhead style={{ fontSize: 12, fontWeight: 800, color: '#55636f', background: '#eef3f6', borderRadius: 6, padding: '5px 8px', margin: '2px 0 4px', display: 'flex', alignItems: 'center', gap: 6 }}>{g}{g === '附属明細書' && <span style={{ fontWeight: 500 }}>（別紙3 ①〜⑲）</span>}</div>
                {items.map((x) => {
                  const on = x.id === cur;
                  const fid = APPENDIX_FAV_PREFIX + x.id;
                  const fav = favs.includes(fid);
                  const favName = APPENDIX_FAVS.find((f) => f.id === fid)?.name ?? x.name;
                  return (
                    // 別紙もほかの帳票と同じく ★ でお気に入り帳票に登録する（確認メモ #598）
                    <div key={x.id} data-report-row style={{ display: 'flex', alignItems: 'flex-start', gap: 2 }}>
                    <button type="button" data-sheet={x.id} onClick={() => pick(x.id)} aria-current={on ? 'true' : undefined} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, width: '100%', textAlign: 'left', padding: '7px 8px', border: 'none', borderRadius: 8, background: on ? accent : 'transparent', color: on ? '#fff' : sheetOk(x, s) ? '#22303c' : '#9aa5b1', fontFamily: 'inherit', cursor: 'pointer', marginBottom: 1 }}>
                      <span style={{ width: x.no.length > 1 && x.group === '附属明細書' ? 30 : 20, flex: 'none', fontSize: 14, fontWeight: 700, textAlign: 'center', opacity: 0.85, whiteSpace: 'nowrap' }}>{x.no}</span>
                      <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: on ? 700 : 500, lineHeight: 1.45 }}>{x.name}</span>
                      {/* 帳票名の右の状態（入力あり・自動作成など）は出さない。保存していない変更だけ知らせる（確認メモ #589） */}
                      {sheetDirty(x) && <span style={{ flex: 'none', fontSize: 12, fontWeight: 800, padding: '1px 6px', borderRadius: 6, background: on ? 'rgba(255,255,255,.22)' : '#fff1d6', color: on ? '#fff' : '#a05a00', marginTop: 2 }}>未保存</span>}
                    </button>
                    <FavStar id={fid} name={favName} on={fav} onToggle={() => { toggleFav(fid); toast.show(fav ? 'お気に入り帳票から外しました' : 'お気に入り帳票に追加しました'); }} />
                    </div>
                  );
                })}
                {g === '附属明細書' && <label style={{ display: 'flex', gap: 5, alignItems: 'center', fontSize: 12, color: '#8290a0', padding: '4px 8px', cursor: 'pointer' }}><input type="checkbox" checked={!hideNa} onChange={(e) => setHideNa(!e.target.checked)} />表示条件を満たさない別紙も表示（就労支援・授産 ⑮〜⑲ など）</label>}
              </div>
            );
          })}
        </nav>

        {/* 右：選んだ別紙の設定・編集／印刷 */}
        <div style={{ minWidth: 0 }}>
          <div style={{ padding: '14px 22px 10px', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ fontFamily: "'Zen Kaku Gothic New', sans-serif", fontWeight: 700, fontSize: 16, minWidth: 0 }}>{sheet.group === '附属明細書' ? `${sheet.no} ` : ''}{sheet.name}</div>
            {sheet.group === '附属明細書' && tag(`別紙3（${sheet.no}）`, '#eef2f6', '#3d4a56')}
            {sheet.unit && tag(`${sheet.unit}で作成`, sheet.unit === '法人全体' ? '#e4f1f0' : '#fff3dc', sheet.unit === '法人全体' ? '#1f6f6b' : '#8a5a00')}
            {condText(sheet) && tag(sheetOk(sheet, s) ? '表示条件あり' : '表示条件を満たしていません', sheetOk(sheet, s) ? '#eef2f6' : '#fdecea', sheetOk(sheet, s) ? '#3d4a56' : '#b03a2e')}
            <span style={{ marginLeft: 'auto', fontSize: 12, color: '#8290a0' }}>{s.fiscalYear}　{s.division}</span>
          </div>
          {peeking && <div data-sheet-peek style={{ margin: '0 22px 10px', padding: '8px 12px', borderRadius: 8, background: '#fff8ea', border: '1px solid #f0dcae', fontSize: 14, color: '#6b4e00', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ flex: 1, minWidth: 0 }}>見本の表示です。対象の事業がある法人で、条件を満たしたときの画面を確認用に表示しています（起動中の法人では印刷されません）。</span>
            <button type="button" onClick={() => { setPeek(false); setMode('設定・編集'); }} style={btn('#5b6773', false, true)}>見本の表示をやめる</button>
          </div>}
          {(() => {
            // 設定・編集の中身。印刷できる別紙は、出力先・詳細設定の横のタブにする（確認メモ #503）
            const fixedRows = sheet.id === 'd9';
            const editNode = (
            <div data-appendix-edit style={{ display: 'grid', gap: 12 }}>
              {/* ---- 注記の編集 ---- */}
              {sheet.editor === 'note' && (
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 200px', gap: 14, alignItems: 'start' }}>
                  <div style={{ display: 'grid', gap: 8 }}>
                    <textarea ref={noteRef} data-note-text aria-label={`${sheet.name}の本文`} value={notes[sheet.id] ?? ''} onChange={(e) => setNotes({ ...notes, [sheet.id]: e.target.value })} rows={18} style={{ ...input, resize: 'vertical', lineHeight: 1.8, fontSize: 14 }} />
                  </div>
                  <div style={{ display: 'grid', gap: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 6, fontSize: 12, color: '#8290a0' }}>注記の表<HelpTip text={['［表挿入］で選んだ表の目印（例 @@表1@@）を、本文のカーソルの位置に入れます', '表の中身は［表編集］で作り、目印の位置に印刷します', '法人全体用と拠点区分用は、本文も表も別々に保存します']} /></div>
                    <button type="button" data-note-insert onClick={() => setPickOpen(true)} style={btn(accent)}>表挿入</button>
                    <button type="button" data-note-edit onClick={() => { const m = (notes[sheet.id] ?? '').match(/@@表(\d)@@/); setTablesOpen(m ? Number(m[1]) : 1); }} style={btn()}>表編集</button>
                    <button type="button" onClick={() => setAsk({ msg: `${sheet.name} の本文と表を既定の内容に戻しますか？`, ok: '既定に戻す', run: () => { setNotes((n) => ({ ...n, [sheet.id]: sheet.id === 'note-base' ? NOTE_BASE_DEFAULT : NOTE_DEFAULT })); setTables((t) => ({ ...t, [sheet.id]: NOTE_TABLES_DEFAULT() })); } })} style={btn()}>既定の設定に戻す</button>
                    <button type="button" data-import-export-btn="注記" onClick={() => setLoad('note')} style={btn()}>インポート／エクスポート</button>
                  </div>
                </div>
              )}

              {/* ---- 附属明細書：明細入力 ---- */}
              {sheet.editor === 'detail' && def && (
                <>
                  {sheet.id === 'd3' ? (() => { const h = getHojoConf(); return <HojoDetail method={h.method} rows={rows.d3 ?? []} conf={hojoConfRows(h.kubuns, rows.d3k ?? [])} grants={h.grants} accent={accent} toast={toast.show} onRows={(r) => setRows((d) => ({ ...d, d3: r }))} onConf={(r) => setRows((d) => ({ ...d, d3k: r }))} />; })() : sheet.id === 'd1' ? <KariireDetail rows={myRows} accts={s.kariireAccts ?? []} tree={s.tree} accent={accent} onChange={(r) => setRows((d) => ({ ...d, d1: r }))} onOpenSettings={goSettings} /> : <div style={card}>
                    <div style={cardHead}>明細入力{fixedRows ? <span style={{ marginLeft: 'auto', fontSize: 12, fontWeight: 500, color: '#8290a0' }}>行は「{displayName('決算附属明細書')}」で選んだ科目です</span> : <button type="button" onClick={() => setRows((d) => ({ ...d, [sheet.id]: [...(d[sheet.id] ?? []), def.cols.map((_, ci) => def.choices?.[ci]?.[0] ?? '')] }))} style={{ ...btn(accent, false, true), marginLeft: 'auto' }}>＋ 行を追加</button>}</div>
                    <div style={{ overflow: 'auto' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                        <thead><tr>{def.cols.map((c, i) => <th key={c} style={{ ...TH, textAlign: def.num.includes(i) ? 'right' : 'left' }}>{c}</th>)}<th style={{ ...TH, width: 50 }} /></tr></thead>
                        <tbody>
                          {myRows.map((r, ri) => <tr key={ri}>{r.map((c, ci) => { const numeric = def.num.includes(ci); const ch = def.choices?.[ci]; if (ch) return <td key={ci} style={TD}><select className="field-input" aria-label={def.cols[ci]} value={c} onChange={(e) => setCell(ri, ci, e.target.value)} style={{ ...input, padding: '4px 8px', fontSize: 14, minWidth: 120 }}>{(ch.includes(c) ? ch : [c, ...ch]).map((o) => <option key={o}>{o}</option>)}</select></td>; if (fixedRows && ci === 0) return <td key={ci} style={{ ...TD, fontWeight: 700, whiteSpace: 'nowrap' }}>{c}</td>; return <td key={ci} style={numeric ? NUM : TD}><input className="field-input" aria-label={def.cols[ci]} value={numeric && c ? yen(toInt(c)) : c} onChange={(e) => setCell(ri, ci, numeric ? String(toInt(e.target.value)) : e.target.value)} inputMode={numeric ? 'numeric' : undefined} style={{ ...(numeric ? numInput : input), padding: '4px 8px', fontSize: 14, minWidth: numeric ? 96 : Math.max(110, Math.max(...myRows.map((x) => (x[ci] ?? '').length)) * 14 + 24), color: numeric && toInt(c) < 0 ? '#c0392b' : undefined }} /></td>; })}<td style={TD}>{!fixedRows && <button type="button" title="この行を削除" onClick={() => setRows((d) => ({ ...d, [sheet.id]: (d[sheet.id] ?? []).filter((_, i) => i !== ri) }))} style={btn('#c0392b', false, true)}>×</button>}</td></tr>)}
                          {myRows.length === 0 && <tr><td colSpan={def.cols.length + 1} style={{ ...TD, textAlign: 'center', color: '#9aa5b1', padding: 24 }}>{fixedRows ? `「${displayName('決算附属明細書')}」で科目を選ぶと、ここに行が出ます。` : '明細がありません。'}</td></tr>}
                        </tbody>
                      </table>
                    </div>
                    {def.hint && <div style={{ padding: '8px 14px', fontSize: 12, color: '#9aa5b1' }}>{def.hint}</div>}
                  </div>}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', fontSize: 14, color: '#5b6773' }}>
                    <span>集計する科目・伝票入力時の監視は「{displayName('決算附属明細書')}」で設定します。</span>
                    <button type="button" onClick={goSettings} style={btn('#5b6773', false, true)}>{displayName('決算附属明細書')}を開く</button>
                  </div>
                </>
              )}

              {/* ---- 自動作成／対象外 ---- */}
              {sheet.editor === 'auto' && (
                !sheetOk(sheet, s) && !peeking ? <Notice>{sheet.na ? <>この明細書は、就労支援事業・授産事業を行う法人が作成するものです。起動中の法人には対象の事業がないため、編集・印刷する内容はありません。<span style={{ display: 'block', marginTop: 8 }}><button type="button" data-peek onClick={() => setPeek(true)} style={btn(accent, false, true)}>条件を満たしたときの画面を見る（見本）</button></span></> : `この明細書は表示条件（${condText(sheet)}）を満たしていないため、印刷できません。`}</Notice>
                  : <>
                    <Notice tone="ok">{sheet.source === STMT_SOURCE ? `この明細書は${STMT_SOURCE}から自動で作成します。この画面で編集する項目はありません。` : <>この明細書は「{sheet.source ?? (sheet.na ? '伝票（就労支援事業・授産事業の区分ごとの集計）' : '伝票')}」から自動で作成します。この画面で編集する項目はありません。</>}</Notice>
                  </>
              )}

              {/* ---- 財産目録の行設定（行の種類つき。確認メモ #487） ---- */}
              {sheet.editor === 'inventory' && (
                <>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{INVENTORY_TABS.map((t) => <button key={t} type="button" onClick={() => { setInvTab(t); setInvSel(null); }} style={btn(invTab === t ? accent : '#5b6773', invTab === t, true)}>{t}<span style={{ opacity: 0.7, marginLeft: 4 }}>{(inv[t] ?? []).length}</span></button>)}</div>
                    <div data-inv-tools style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      <button type="button" onClick={() => moveInv(-1)} style={btn('#5b6773', false, true)}>上へ移動</button><button type="button" onClick={() => moveInv(1)} style={btn('#5b6773', false, true)}>下へ移動</button>
                      <button type="button" data-inv-insert onClick={() => setInvAdd({ at: invSel ?? invRows.length, kind: '通常行' })} style={btn('#5b6773', false, true)}>行挿入</button>
                      <button type="button" data-inv-append onClick={() => setInvAdd({ at: invRows.length, kind: '通常行' })} style={btn('#5b6773', false, true)}>行追加</button>
                      <button type="button" onClick={() => { if (invSel != null) { setInvRows(invRows.filter((_, i) => i !== invSel)); setInvSel(null); } else toast.show('削除する行を選んでください'); }} style={btn('#c0392b', false, true)}>行削除</button>
                      <button type="button" onClick={() => setAsk({ msg: `「${invTab}」の全行を削除しますか？`, ok: '全行削除', run: () => { setInv((v) => ({ ...v, [invTab]: [] })); setInvSel(null); } })} style={btn('#c0392b', false, true)}>全行削除</button>
                      <button type="button" onClick={() => setAsk({ msg: '財産目録の行設定を、貸借対照表の科目から作成した既定の内容に戻しますか？', ok: '既定に戻す', run: () => { setInv(cloneInv()); setInvSel(null); } })} style={btn('#5b6773', false, true)}>既定に戻す</button>
                      <button type="button" data-import-export-btn="財産目録の行設定" onClick={() => setLoad('inv')} style={{ ...btn('#5b6773', false, true), marginLeft: 'auto' }}>インポート／エクスポート</button>
                    </div>
                    <div style={{ ...card, overflowX: 'auto' }}>
                      <table data-inv-table style={{ width: '100%', borderCollapse: 'collapse' }}>
                        <thead><tr><th style={{ ...THI, width: 34 }}>#</th><th style={{ ...THI, width: 184 }}>行の種類</th><th style={THI}>名称（貸借対照表科目）</th><th style={THI}>場所・物量等</th><th style={{ ...THI, width: 170 }}>金額の取り方</th><th style={{ ...THI, textAlign: 'right', width: 116 }}>金額</th><th style={{ ...THI, width: 64, textAlign: 'center', lineHeight: 1.3 }}>合計行に<br />加算</th></tr></thead>
                        <tbody>{invRows.map((r, i) => {
                          const amt = invAmountOf(r, invRows, inv);
                          const normal = NORMAL_KINDS.includes(r.kind);
                          const bg = invSel === i ? '#eef2f6' : r.kind === '小計行' ? '#fff8d6' : r.kind === '合計行' ? '#efe6fb' : 'transparent';
                          const cellIn = { ...input, padding: '4px 8px', fontSize: 14 };
                          return (
                            <Fragment key={r.id}>
                            <tr data-inv-row={r.kind} onClick={() => setInvSel(i)} style={{ background: bg, cursor: 'pointer' }}>
                              <td style={TDI}>{i + 1}</td>
                              <td style={TDI}><select className="field-input" aria-label={`${i + 1}行目の種類`} value={r.kind} onFocus={() => setInvSel(i)} onChange={(e) => { const k = e.target.value as InvKind; setInvRow(r.id, { kind: k, refs: [], src: '手入力', acct: undefined, total: k === '合計行' ? TAB_TOTAL[invTab] : undefined, name: k === '合計行' && !r.name ? TAB_TOTAL[invTab] : r.name }); }} style={{ ...cellIn, width: '100%', minWidth: 150 }}>{INV_KINDS.map((k) => <option key={k.kind} value={k.kind}>{k.kind}</option>)}</select></td>
                              <td style={TDI}><input className="field-input" aria-label={`${i + 1}行目の名称`} value={r.name} onFocus={() => setInvSel(i)} onChange={(e) => setInvRow(r.id, { name: e.target.value })} style={{ ...cellIn, width: '100%', minWidth: 120, boxSizing: 'border-box' }} /></td>
                              <td style={TDI}>{normal ? <input className="field-input" aria-label={`${i + 1}行目の場所・物量等`} value={r.place} onFocus={() => setInvSel(i)} onChange={(e) => setInvRow(r.id, { place: e.target.value })} style={{ ...cellIn, width: '100%', minWidth: 96, boxSizing: 'border-box' }} /> : null}</td>
                              <td style={TDI}>
                                {r.kind === '通常行' && (
                                  <div style={{ display: 'flex', gap: 4, minWidth: 150 }}>
                                    <select className="field-input" aria-label={`${i + 1}行目の金額の取り方`} value={r.src ?? '手入力'} onFocus={() => setInvSel(i)} onChange={(e) => setInvRow(r.id, { src: e.target.value as '手入力' | '会計' })} style={{ ...cellIn, width: r.src === '会計' ? 76 : '100%' }}><option value="手入力">手入力</option><option value="会計">会計</option></select>
                                    {r.src === '会計' && <select className="field-input" aria-label={`${i + 1}行目の会計の科目`} value={r.acct ?? ''} onChange={(e) => setInvRow(r.id, { acct: e.target.value })} style={{ ...cellIn, flex: 1, minWidth: 0 }}><option value="">（科目）</option>{INV_ACCTS.map((a) => <option key={a}>{a}</option>)}</select>}
                                  </div>
                                )}
                                {r.kind === '通常行【勘定科目指定】' && <select className="field-input" aria-label={`${i + 1}行目の科目`} value={r.acct ?? ''} onFocus={() => setInvSel(i)} onChange={(e) => setInvRow(r.id, { acct: e.target.value })} style={{ ...cellIn, width: '100%', minWidth: 150 }}><option value="">（科目を選ぶ）</option>{DEP_ACCOUNTS.map((a) => <option key={a}>{a}</option>)}</select>}
                                {r.kind === '通常行【固定資産指定】' && <button type="button" data-inv-pick="assets" onClick={() => { setInvSel(i); setInvPick({ id: r.id, sel: [...(r.refs ?? [])] }); }} style={btn('#5b6773', false, true)}>資産を選ぶ（{(r.refs ?? []).length} 件）</button>}
                                {r.kind === '小計行' && <button type="button" data-inv-pick="rows" onClick={() => { setInvSel(i); setInvPick({ id: r.id, sel: [...(r.refs ?? [])] }); }} style={btn('#5b6773', false, true)}>行を選ぶ（{(r.refs ?? []).length} 行）</button>}
                                {r.kind === '合計行' && <select className="field-input" data-inv-total aria-label={`${i + 1}行目の合計の種類`} value={r.total ?? TAB_TOTAL[invTab]} onFocus={() => setInvSel(i)} onChange={(e) => { const k = e.target.value as TotalKind; setInvRow(r.id, { total: k, name: !r.name || r.name === (r.total ?? TAB_TOTAL[invTab]) || r.name === `${invTab}合計` ? k : r.name }); }} style={{ ...cellIn, width: '100%', minWidth: 150 }}>{TOTAL_KINDS.map((k) => <option key={k}>{k}</option>)}</select>}
                              </td>
                              <td style={NUMI}>{r.kind === '通常行' && r.src !== '会計' ? <input className="field-input" aria-label={`${i + 1}行目の金額`} value={r.amount} onFocus={() => setInvSel(i)} onChange={(e) => setInvRow(r.id, { amount: e.target.value })} onBlur={() => setInvRow(r.id, { amount: r.amount.trim() ? yen(toInt(r.amount)) : '' })} inputMode="numeric" style={{ ...numInput, padding: '4px 8px', fontSize: 14, width: 104 }} /> : amt == null ? '' : <b style={{ fontWeight: r.kind === '小計行' || r.kind === '合計行' ? 800 : 600 }}>{yen(amt)}</b>}</td>
                              <td style={{ ...TDI, textAlign: 'center' }}>{(normal || r.kind === '小計行') && <input type="checkbox" data-inv-sum aria-label={`${i + 1}行目を合計行に加算する`} checked={addsToTotal(r)} onChange={(e) => setInvRow(r.id, { sum: e.target.checked })} />}</td>
                            </tr>
                            {/* 固定資産のタブ：建物である（取得年度）と、取得価額・減価償却累計額の印刷（確認メモ #519・#520） */}
                            {fixedTab && normal && (() => {
                              const c = costOf(r);
                              return (
                              <tr data-inv-sub-row style={{ background: invSel === i ? '#eef2f6' : '#fafbfc' }} onClick={() => setInvSel(i)}>
                                <td style={TDI} />
                                <td colSpan={cols - 1} style={{ ...TDI, padding: '2px 6px 4px' }}>
                                  <div style={{ display: 'flex', gap: '6px 18px', flexWrap: 'wrap', alignItems: 'center', fontSize: 14 }}>
                                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap', cursor: 'pointer' }}><input type="checkbox" data-inv-building checked={!!r.building} onChange={(e) => setInvRow(r.id, { building: e.target.checked })} />建物である</label>
                                      <input className="field-input" data-inv-year aria-label={`${i + 1}行目の取得年度`} disabled={!r.building} value={r.year ?? ''} onFocus={() => setInvSel(i)} onChange={(e) => setInvRow(r.id, { year: e.target.value })} placeholder="取得年度" style={{ ...cellIn, width: 110, opacity: r.building ? 1 : 0.45 }} />
                                    </span>
                                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap', cursor: 'pointer' }}><input type="checkbox" data-inv-costprint checked={!!r.costPrint} onChange={(e) => setInvRow(r.id, { costPrint: e.target.checked, ...(e.target.checked && r.kind === '通常行' ? { cost: r.cost ?? { src: '手入力', amount: '' }, accum: r.accum ?? { src: '手入力', amount: '' } } : {}) })} />取得価額・減価償却累計額を印刷する</label>
                                    {r.costPrint && r.kind !== '通常行' && c && <span data-inv-cost-auto style={{ color: '#5b6773', fontVariantNumeric: 'tabular-nums' }}>取得価額 {yen(c.cost)}　減価償却累計額 {yen(c.accum)}</span>}
                                    {r.costPrint && r.kind === '通常行' && ([['cost', '取得価額', DEP_ACCOUNTS], ['accum', '減価償却累計額', ACCUM_ACCTS]] as const).map(([key, label, accts]) => {
                                      const a = r[key] ?? { src: '手入力' as const, amount: '' };
                                      const setA = (p: Partial<InvAmt>) => setInvRow(r.id, { [key]: { ...a, ...p } });
                                      return (
                                        <span key={key} data-inv-amt={key} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                                          <b style={{ fontSize: 12, color: '#5b6773' }}>{label}</b>
                                          <select className="field-input" aria-label={`${i + 1}行目の${label}の取り方`} value={a.src} onChange={(e) => setA({ src: e.target.value as InvAmt['src'] })} style={{ ...cellIn, width: 86 }}><option value="手入力">手入力</option><option value="会計">会計</option></select>
                                          {a.src === '会計'
                                            ? <select className="field-input" aria-label={`${i + 1}行目の${label}の科目`} value={a.acct ?? ''} onChange={(e) => setA({ acct: e.target.value })} style={{ ...cellIn, width: 180 }}><option value="">（科目）</option>{accts.map((x) => <option key={x}>{x}</option>)}</select>
                                            : <input className="field-input" aria-label={`${i + 1}行目の${label}`} inputMode="numeric" value={a.amount} onChange={(e) => setA({ amount: e.target.value })} onBlur={() => setA({ amount: a.amount.trim() ? yen(toInt(a.amount)) : '' })} style={{ ...numInput, padding: '4px 8px', fontSize: 14, width: 120 }} />}
                                          {a.src === '会計' && <span style={{ fontVariantNumeric: 'tabular-nums' }}>{yen(amtOf(a))}</span>}
                                        </span>
                                      );
                                    })}
                                  </div>
                                </td>
                              </tr>
                              );
                            })()}
                            </Fragment>
                          );
                        })}{invRows.length === 0 && <tr><td colSpan={cols} style={{ ...TDI, textAlign: 'center', color: '#9aa5b1', padding: 24 }}>行がありません。</td></tr>}</tbody>
                      </table>
                    </div>
                  <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 14, padding: '8px 12px', background: '#f8fafc', borderRadius: 10, fontVariantNumeric: 'tabular-nums' }}>
                    <span>資産合計 <b>{yen(totalAmount('資産合計', inv))}</b></span><span>負債合計 <b>{yen(totalAmount('負債合計', inv))}</b></span><span>差引純資産 <b>{yen(totalAmount('差引純資産', inv))}</b></span>
                  </div>
                </>
              )}

              {/* ---- 積立金・積立資産明細書：科目ごとの摘要（確認メモ #489） ---- */}
              {sheet.editor === 'tsumi' && (
                <>
                  <div style={card}>
                    <div style={cardHead}>科目ごとの摘要<span style={{ marginLeft: 'auto', fontSize: 12, fontWeight: 500, color: '#8290a0' }}>科目は「{displayName('決算附属明細書')}」の 設定２ で選んだものです</span></div>
                    <table data-tsumi-table style={{ width: '100%', borderCollapse: 'collapse' }}>
                      <thead><tr><th style={{ ...TH, width: 110 }}>区分</th><th style={{ ...TH, width: 280 }}>科目</th><th style={TH}>摘要</th></tr></thead>
                      <tbody>
                        {tsumiList.map((t) => (
                          <tr key={t.side + t.name}>
                            <td style={TD}><span style={{ fontSize: 12, fontWeight: 700, padding: '2px 8px', borderRadius: 8, background: t.side === '積立金' ? '#e4f1f0' : '#fff3dc', color: t.side === '積立金' ? '#1f6f6b' : '#8a5a00' }}>{t.side}</span></td>
                            <td style={{ ...TD, fontWeight: 700 }}>{t.name}</td>
                            <td style={TD}><input className="field-input" aria-label={`${t.name}の摘要`} value={tsumiNote[t.name] ?? ''} onChange={(e) => setTsumiNote((n) => ({ ...n, [t.name]: e.target.value }))} placeholder="例：園舎の大規模修繕に備えるため" style={{ ...input, padding: '4px 8px', fontSize: 14, width: '100%', boxSizing: 'border-box' }} /></td>
                          </tr>
                        ))}
                        {tsumiList.length === 0 && <tr><td colSpan={3} style={{ ...TD, textAlign: 'center', color: '#9aa5b1', padding: 24 }}>「{displayName('決算附属明細書')}」で科目を選ぶと、ここに行が出ます。</td></tr>}
                      </tbody>
                    </table>
                  </div>
                  <div><button type="button" onClick={goSettings} style={btn('#5b6773', false, true)}>{displayName('決算附属明細書')}を開く</button></div>
                </>
              )}

              {/* ---- ⑤⑭ 貸付金（借入金）残高明細書：明細の種類ごとの入力（確認メモ #515・#516） ---- */}
              {sheet.editor === 'kashi' && (KASHI_GROUPS[sheet.id] ?? []).map((g) => {
                const opts = kashiChoices(g.kind);
                const mine = (rows[sheet.id] ?? []).map((r, ri) => ({ r, ri })).filter((x) => x.r[0] === g.name);
                const sel = (ri: number, ci: number, v: string, same: boolean, label: string) => (
                  <select className="field-input" aria-label={label} value={v} onChange={(e) => setCell(ri, ci, e.target.value)} aria-invalid={same} style={{ ...input, padding: '4px 8px', fontSize: 14, minWidth: 170, borderColor: same ? '#c0392b' : undefined }}>
                    <option value="">（選択）</option>
                    {(v && !opts.includes(v) ? [v, ...opts] : opts).map((o) => <option key={o}>{o}</option>)}
                  </select>
                );
                return (
                  <div key={g.name} data-kashi-group={g.name} style={card}>
                    <div style={cardHead}>{g.name}<button type="button" data-kashi-add={g.name} onClick={() => setRows((d) => ({ ...d, [sheet.id]: [...(d[sheet.id] ?? []), [g.name, '', '', '0', '']] }))} style={{ ...btn(accent, false, true), marginLeft: 'auto' }}>＋ 行を追加</button></div>
                    <div style={{ overflow: 'auto' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                        <thead><tr><th style={TH}>貸付元の区分</th><th style={TH}>借入先の区分</th><th style={{ ...TH, textAlign: 'right' }}>前年度末残高</th><th style={TH}>使用目的等</th><th style={{ ...TH, width: 50 }} /></tr></thead>
                        <tbody>
                          {mine.map(({ r, ri }) => {
                            const same = !!r[1] && r[1] === r[2];
                            return (
                              <tr key={ri}>
                                <td style={TD}>{sel(ri, 1, r[1] ?? '', same, '貸付元の区分')}</td>
                                <td style={TD}>{sel(ri, 2, r[2] ?? '', same, '借入先の区分')}{same && <div role="alert" style={{ fontSize: 12, color: '#c0392b', marginTop: 4 }}>貸付元と同じ区分は選べません</div>}</td>
                                <td style={NUM}><input className="field-input" aria-label="前年度末残高" inputMode="numeric" value={r[3] ? yen(toInt(r[3])) : ''} onChange={(e) => setCell(ri, 3, String(toInt(e.target.value)))} style={{ ...numInput, padding: '4px 8px', fontSize: 14, minWidth: 120 }} /></td>
                                <td style={TD}><input className="field-input" aria-label="使用目的等" value={r[4] ?? ''} onChange={(e) => setCell(ri, 4, e.target.value)} style={{ ...input, padding: '4px 8px', fontSize: 14, minWidth: 200 }} /></td>
                                <td style={TD}><button type="button" title="この行を削除" onClick={() => setRows((d) => ({ ...d, [sheet.id]: (d[sheet.id] ?? []).filter((_, i) => i !== ri) }))} style={btn('#c0392b', false, true)}>×</button></td>
                              </tr>
                            );
                          })}
                          {mine.length === 0 && <tr><td colSpan={5} style={{ ...TD, textAlign: 'center', color: '#9aa5b1', padding: 16 }}>明細がありません。</td></tr>}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })}

              {/* ---- 帳票ごとの保存（確認メモ #512） ---- */}
              {sheet.editor !== 'auto' && (() => {
                const sd = sheetDirty(sheet);
                return (
                  <div data-appendix-savebar style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }}>
                    {sd && <span data-appendix-dirty style={{ fontSize: 12, fontWeight: 700, padding: '3px 8px', borderRadius: 8, background: '#fff7e6', color: '#8a5a00' }}>保存で変更内容を確定してください。</span>}
                    <button type="button" data-appendix-cancel disabled={!sd} onClick={() => cancelSheet(sheet)} style={{ ...btn(), opacity: sd ? 1 : 0.45 }}>キャンセル</button>
                    <button type="button" className="submit-btn" data-appendix-save disabled={!sd} onClick={() => saveSheet(sheet)} style={{ ...btn(accent, true), opacity: sd ? 1 : 0.45 }}>保存</button>
                  </div>
                );
              })()}
            </div>
            );
            if (!canPrint) return <div style={{ padding: '14px 22px 22px', display: 'grid', gap: 12 }}>{editNode}</div>;
            const extraTab = { label: '設定・編集', node: editNode };
            return (
            <div style={{ padding: '4px 22px 22px' }}>
              <div style={{ ...card, overflow: 'visible', ['--print-foot-bottom' as string]: 'var(--proto-dock-space, 0px)', ['--print-foot-radius' as string]: '0 0 12px 12px' }}>
                {/* ⑧ 固定資産の明細書は、減価償却の同じ帳票と同じ印刷画面（詳細設定も共有。確認メモ #425） */}
                {sheet.id === 'd8' ? <DepPrintPanel key={sheet.id} name={sheet.name} accent={accent} extraTab={extraTab} tab={mode} onTab={setMode} onRun={(v, o) => {
                  const t = String(v.title || sheet.name);
                  if (o === 'preview') { setPreview({ title: t, opts: { from: String(v.periodFrom ?? ''), to: String(v.periodTo ?? ''), output: '画面へプレビューする' } }); return; }
                  const spec: ExportSpec = { kind: o, title: t, meta: s.division, ...tableOf(sheet) };
                  if (o === 'print') toast.show(runExport(spec)); else setExp(spec);
                }} /> : <PrintFlow key={sheet.id} report={reportOf(sheet)} accent={accent} data={tableOf(sheet)} extraTab={extraTab} tab={mode} onTab={setMode} onPreview={(title, opts) => setPreview({ title, opts })} />}
              </div>
            </div>
            );
          })()}
        </div>
      </div>

      {/* 財産目録：行を足すときの種類（確認メモ #487） */}
      <Modal open={!!invAdd} onClose={() => setInvAdd(null)} width={560} title="行の種類">
        {invAdd && <div style={{ padding: '14px 22px 18px', display: 'grid', gap: 12 }}>
          <div role="radiogroup" aria-label="行の種類" style={{ display: 'grid', gap: 4 }}>
            {INV_KINDS.map((k) => (
              <label key={k.kind} data-inv-kind={k.kind} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '7px 10px', borderRadius: 8, background: invAdd.kind === k.kind ? '#eef2f6' : 'transparent', cursor: 'pointer' }}>
                <input type="radio" checked={invAdd.kind === k.kind} onChange={() => setInvAdd({ ...invAdd, kind: k.kind })} style={{ marginTop: 4 }} />
                <span style={{ display: 'grid', gap: 2 }}><b style={{ fontSize: 14 }}>{k.kind}</b><span style={{ fontSize: 12, color: '#7a8794' }}>{k.note}</span></span>
              </label>
            ))}
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" onClick={() => setInvAdd(null)} style={btn()}>キャンセル</button>
            <button type="button" className="submit-btn" data-inv-add-ok onClick={() => {
              const k = invAdd.kind;
              const row: InvRow = { id: newInvId(), kind: k, name: k === '小計行' ? '小計' : k === '合計行' ? TAB_TOTAL[invTab] : '', place: '', amount: '', src: '手入力', refs: [], total: k === '合計行' ? TAB_TOTAL[invTab] : undefined };
              setInvRows([...invRows.slice(0, invAdd.at), row, ...invRows.slice(invAdd.at)]);
              setInvSel(invAdd.at); setInvAdd(null);
            }} style={btn(accent, true)}>決定</button>
          </div>
        </div>}
      </Modal>
      {/* 財産目録：金額の指定（固定資産指定＝資産、小計行＝行、合計行＝行の種類） */}
      {(() => {
        const row = invPick ? invRows.find((r) => r.id === invPick.id) : undefined;
        if (!invPick || !row) return null;
        const opts: { key: string; label: ReactNode }[] = row.kind === '通常行【固定資産指定】'
          ? DEP_ASSETS.map((a) => ({ key: a.code, label: <><span style={{ width: 52, color: '#7a8794', fontVariantNumeric: 'tabular-nums' }}>{a.code}</span><span style={{ flex: 1 }}>{a.name}<span style={{ fontSize: 12, color: '#9aa5b1', marginLeft: 6 }}>{a.account}</span></span><span style={{ fontVariantNumeric: 'tabular-nums' }}>{yen(a.book)}</span></> }))
          : row.kind === '小計行'
            ? invRows.map((x, i) => ({ x, i })).filter(({ x }) => NORMAL_KINDS.includes(x.kind)).map(({ x, i }) => ({ key: x.id, label: <><span style={{ width: 28, color: '#7a8794' }}>{i + 1}</span><span style={{ flex: 1 }}>{x.name || '（名称なし）'}</span><span style={{ fontVariantNumeric: 'tabular-nums' }}>{yen(invAmountOf(x, invRows) ?? 0)}</span></> }))
            : [];
        const title = row.kind === '通常行【固定資産指定】' ? '集計する固定資産' : '小計する行';
        return (
          <Modal open onClose={() => setInvPick(null)} width={600} title={title}>
            <div style={{ padding: '14px 22px 18px', display: 'grid', gap: 12 }}>
              <div data-inv-pick-list style={{ border: '1px solid #cfd8e0', borderRadius: 8, maxHeight: 360, overflowY: 'auto' }}>
                {opts.map((o) => {
                  const on = invPick.sel.includes(o.key);
                  return (
                    <label key={o.key} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', borderBottom: '1px solid #f1f4f6', fontSize: 14, cursor: 'pointer', background: on ? '#f3f8f7' : '#fff' }}>
                      <input type="checkbox" checked={on} onChange={(e) => setInvPick({ ...invPick, sel: e.target.checked ? [...invPick.sel, o.key] : invPick.sel.filter((k) => k !== o.key) })} />
                      {o.label}
                    </label>
                  );
                })}
                {opts.length === 0 && <div style={{ padding: 14, fontSize: 14, color: '#9aa5b1' }}>小計できる通常行がありません。</div>}
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" onClick={() => setInvPick(null)} style={btn()}>キャンセル</button>
                <button type="button" className="submit-btn" onClick={() => { setInvRow(row.id, { refs: invPick.sel }); setInvPick(null); }} style={btn(accent, true)}>決定</button>
              </div>
            </div>
          </Modal>
        );
      })()}
      {/* 確認（既定に戻す・全行削除・変更の破棄） */}
      <Modal open={!!ask} onClose={() => setAsk(null)} width={440} title="確認" strict>
        {ask && <div style={{ padding: '16px 22px 18px', display: 'grid', gap: 14 }}><div style={{ fontSize: 14, lineHeight: 1.8 }}>{ask.msg}</div><div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}><button type="button" onClick={() => setAsk(null)} style={btn()}>キャンセル</button><button type="button" onClick={() => { ask.run(); setAsk(null); }} style={btn('#c0392b', true)}>{ask.ok}</button></div></div>}
      </Modal>
      {/* 注記の表：挿入する表の選択画面／注記表 設定画面（確認メモ #390） */}
      {pickOpen && <NoteTablePickDialog accent={accent} onCancel={() => setPickOpen(false)} onPick={insertTable} />}
      {tablesOpen != null && <NoteTablesDialog value={tables[sheet.id] ?? {}} initial={tablesOpen} accent={accent} onCancel={() => setTablesOpen(null)} onOk={(v) => { setTables({ ...tables, [sheet.id]: v }); setTablesOpen(null); toast.show('注記の表を設定しました'); }} />}
      {/* 財産目録の行設定／注記のインポート／エクスポート（確認事項「インポート・エクスポート処理の統一」） */}
      <ImportExportDialog open={!!load} onClose={() => setLoad(null)} name={load === 'inv' ? '財産目録の行設定' : sheet.name} accent={accent} format="JSON"
        exportDesc={null}
        onExport={() => { if (load) saveFile(load); }}
        importDesc="読み込んだ内容は「保存」で確定します。"
        accept=".json,application/json"
        onImport={(f) => onFile(f)}
        onSample={loadSample}
        importWarn="「保存」で確定したあとは、読み込む前の内容に戻せません（「既定に戻す」で初期状態には戻せます）。" />
      {/* プレビュー */}
      <ExportDialog spec={exp} onClose={() => setExp(null)} accent={accent} />
      <PreviewModal open={!!preview} onClose={() => setPreview(null)} title={preview?.title ?? ''} opts={preview?.opts} accent={accent} pages={1} data={preview ? tableOf(sheet) : undefined}>
        {preview && sheet.editor === 'note' ? <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontFamily: 'inherit', lineHeight: 1.9 }}>{notes[sheet.id] ?? ''}</pre> : undefined}
      </PreviewModal>
    </>
  );
  if (embedded) return <div data-appendix-embedded>{body}</div>;
  return (
    <SettingsShell variant={variant} title="別紙（注記・附属明細書・財産目録）">
      {body}
    </SettingsShell>
  );
}
