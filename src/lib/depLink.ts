// 減価償却との連動設定（各種設定 › 減価償却連動）の候補の科目と、保存した内容。
//   伝票入力（登録後に固定資産の登録へ進む。確認メモ #592）と、固定資産の登録の補助金設定（国庫補助金の伝票から選ぶ。#594）でも使う。

import { useSyncExternalStore } from 'react';
import { ACCOUNT_META } from './accounts';
import { GROUPS, initRows } from './accountMaster';

export interface Item { code: string; name: string }
const meta = (f: (m: (typeof ACCOUNT_META)[number]) => boolean): Item[] => ACCOUNT_META.filter(f).map((m) => ({ code: m.code, name: m.name }));
const extra = (list: [string, string][]): Item[] => list.map(([code, name]) => ({ code, name }));
const codes = (items: Item[], re: RegExp) => items.filter((i) => re.test(i.name)).map((i) => i.code);

/** 勘定科目の費目（表示コードの上2桁が属する項目の費目） */
const himokuOf = (code: string) => GROUPS.find((g) => code.startsWith(g.prefix))?.himoku ?? '';
/* 候補に出す科目は、固定資産に関係する次の条件の科目だけ（現行と同じ。確認メモ #590）
     固定資産科目：勘定科目の費目 51・52、備品科目：資金科目の費目 2、国庫補助金等特別積立金積立額：勘定科目の費目 71 */
export const FIXED_ITEMS = ([...meta((m) => m.cls === '資産' && !/定期預金|有価証券/.test(m.name)), ...extra([['1535', '構築物'], ['1545', '機械及び装置'], ['1550', '車輌運搬具'], ['1560', '建物附属設備'], ['1570', '建設仮勘定'], ['1580', '有形リース資産'], ['1591', '建物減価償却累計額'], ['1592', '構築物減価償却累計額'], ['1593', '器具及び備品減価償却累計額']])]).filter((i) => ['51', '52'].includes(himokuOf(i.code)));
export const EQUIP_ITEMS: Item[] = initRows().filter((r) => r.fundHimoku === '2' && r.fund !== '—').map((r) => ({ code: r.code, name: r.fund })).filter((x, k, a) => a.findIndex((y) => y.name === x.name) === k);
export const CASH_ITEMS = meta((m) => m.cls === '現預金');
export const SUBSIDY_INCOME_ITEMS = [...extra([['4810', '施設整備等補助金収益'], ['4815', '設備資金借入金元金償還補助金収益'], ['4830', '施設整備等寄附金収益'], ['4840', '設備資金借入金元金償還寄附金収益']]), ...meta((m) => m.cls === '収益' && /補助金/.test(m.name))];
/** 国庫補助金等特別積立金積立額は勘定科目の費目 71 */
export const RESERVE_IN_HIMOKU: Record<string, string> = { '6810': '71' };
export const RESERVE_IN_ITEMS = extra([['6810', '国庫補助金等特別積立金積立額'], ['6510', '国庫補助金等特別積立金取崩額（除却等）'], ['6710', '建物売却損・処分損'], ['6720', '器具及び備品売却損・処分損'], ['6730', 'ソフトウェア売却損・処分損']]);
export const RESERVE_ACCT_ITEMS = extra([['3210', '国庫補助金等特別積立金']]);
export const DEFAULTS = {
  fixed: codes(FIXED_ITEMS, /土地|建物|構築物|機械|車輌|器具|ソフトウェア|リース|累計額|仮勘定/),
  equip: codes(EQUIP_ITEMS, /消耗器具|器具|備品|修繕|消耗品/),
  reserveIn: codes(RESERVE_IN_ITEMS, /積立額$/),
  cash: CASH_ITEMS.map((i) => i.code),
  subsidy: codes(SUBSIDY_INCOME_ITEMS, /元金償還補助金/),
  autoIn: codes(RESERVE_IN_ITEMS, /積立額$/),
  autoAcct: RESERVE_ACCT_ITEMS.map((i) => i.code),
};

/** 保存した連動の設定（科目コード） */
export type DepLink = typeof DEFAULTS & { watch: boolean; autoOn: boolean; tekiyo: string };
let saved: DepLink = { ...DEFAULTS, watch: true, autoOn: false, tekiyo: '国庫補助金等特別積立金 積立（自動）' };
const subs = new Set<() => void>();
export const getDepLink = () => saved;
export const saveDepLink = (v: DepLink) => { saved = v; subs.forEach((f) => f()); };
export const useDepLink = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => saved);
/** コードの一覧を科目名にする */
export const namesOf = (items: Item[], cs: string[]) => items.filter((i) => cs.includes(i.code)).map((i) => i.name);
