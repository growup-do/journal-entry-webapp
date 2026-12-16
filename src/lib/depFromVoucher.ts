// 伝票から減価償却への登録（確認メモ #592。現行の動きは Windows の現行システムで確かめた内容に合わせる）
//   ・減価償却連動で選んだ固定資産科目・備品科目を「借方」にした伝票を登録すると、登録のあとに
//     「減価償却に登録しますか？」と聞く。貸方だけのときは何も聞かない。
//   ・「登録画面を開く」で、伝票の内容（科目・名称＝摘要（空なら取引先）・取得日・数量 1・単価＝金額）を入れた
//     固定資産／備品の登録画面を、伝票の行の数だけ順に開く。登録・キャンセルのどちらでも次へ進み、終わったら元の画面へ戻る。
//   ・登録した資産は伝票と結び付けておき、その伝票を訂正・削除するときは「登録した固定資産・備品は削除します」と
//     警告する（キャンセルで訂正・削除そのものを取りやめる）。

import { askConfirm } from '../components/ConfirmDialog';
import { getSession } from '../store/session';
import type { Voucher } from '../store/journalStore';
import { initRows } from './accountMaster';
import { EQUIP_ITEMS, FIXED_ITEMS, getDepLink, namesOf } from './depLink';

export interface DepDraft { kind: '資産' | '備品'; voucherId: number; account: string; name: string; /** 伝票の日付（m/d） */ date: string; amount: number }
type Linked = { kind: '資産' | '備品'; code: string; name: string };

/** 減価償却の画面が持っている登録内容（固定資産・備品の一覧など）。伝票側から結び付いた資産を消すために共有する */
export const depKept = new Map<string, unknown>();

let queue: DepDraft[] = [];
let total = 0;
let returnTo = '';
const links = new Map<number, Linked[]>();
let nav: { go: (label: string) => void; page: string } | null = null;

/** 画面の移動（メニューからの移動と同じ扱い）と、いまの画面。FormScreen が登録する */
export const setDepNav = (go: (label: string) => void, page: string) => { nav = { go, page }; };

let fundOf: Map<string, string> | undefined;
/** 借方の科目が連動の対象か。固定資産科目を先に見る */
function kindOf(kari: string): DepDraft['kind'] | null {
  const link = getDepLink();
  if (namesOf(FIXED_ITEMS, link.fixed).includes(kari)) return '資産';
  // 備品科目は資金科目で指定する（確認メモ #590）。伝票の借方の勘定科目に対応する資金科目で見る
  const fund = (fundOf ??= new Map(initRows().map((r) => [r.name, r.fund]))).get(kari);
  if (fund && namesOf(EQUIP_ITEMS, link.equip).includes(fund)) return '備品';
  return null;
}

export function draftsOf(vs: Voucher[]): DepDraft[] {
  const s = getSession();
  if (!s.access.core || !s.access.dep) return [];
  return vs.flatMap((v) => {
    const kind = kindOf(v.kari);
    const amount = v.kariAmount ?? v.amount;
    if (!kind || !(amount > 0)) return [];
    return [{ kind, voucherId: v.id, account: v.kari, name: v.tekiyo.trim() || v.gyosha || '', date: v.date, amount }];
  });
}

/** 登録した伝票に連動の対象があれば、減価償却に登録するか聞き、「登録画面を開く」なら登録画面へ移る */
export async function offerDepRegister(vs: Voucher[]) {
  const ds = draftsOf(vs);
  if (!ds.length || !nav) return;
  const kinds = Array.from(new Set(ds.map((d) => d.kind)));
  const what = kinds.length === 2 ? '固定資産・備品' : kinds[0] === '資産' ? '固定資産' : '備品';
  const ok = await askConfirm({
    title: '減価償却への登録',
    message: `${what}の登録の伝票が登録されました${ds.length > 1 ? `（${ds.length} 行）` : ''}。続けて減価償却の${what}の登録画面を開いて登録しますか？\n登録しない場合は、減価償却には登録されません。`,
    okLabel: '登録画面を開く',
    cancelLabel: '登録しない',
  });
  if (!ok || !nav) return;
  queue = ds;
  total = ds.length;
  returnTo = nav.page;
  nav.go(draftView(ds[0]));
}

export const peekDraft = (): DepDraft | undefined => queue[0];
export const draftProgress = () => ({ index: total - queue.length + 1, total });
export const draftReturnTo = () => returnTo;
/** いまの登録画面を終えて次へ。次がなければ元の画面へ戻り、undefined を返す */
export function nextDraft(): DepDraft | undefined {
  queue = queue.slice(1);
  if (queue.length) return queue[0];
  finishDrafts();
  return undefined;
}
/** 登録画面の画面キー */
export const draftView = (d: DepDraft) => (d.kind === '資産' ? '固定資産台帳' : '備品台帳');
/** 次の登録画面へ移る（固定資産と備品で画面が違うとき） */
export const goDraftView = (d: DepDraft) => nav?.go(draftView(d));
/** ほかの画面へ移ったときは、残りを開かない */
export const dropDrafts = () => { queue = []; total = 0; returnTo = ''; };
/** 残りの登録画面を開かずに元の画面へ戻る */
export function finishDrafts() {
  const back = returnTo;
  queue = [];
  total = 0;
  returnTo = '';
  if (back && nav) nav.go(back);
}

export function linkDraft(d: DepDraft, code: string, name: string) {
  links.set(d.voucherId, [...(links.get(d.voucherId) ?? []), { kind: d.kind, code, name }]);
}

/** 伝票を訂正・削除する前の確認。伝票から登録した固定資産・備品があれば、それを削除してよいか聞く。
 *  OK ならその資産を減価償却から削除して true、キャンセルなら false（訂正・削除を取りやめる） */
export async function confirmDepUnlink(ids: number[], op: '訂正' | '削除'): Promise<boolean> {
  const hit = ids.flatMap((id) => links.get(id) ?? []);
  if (!hit.length) return true;
  const ok = await askConfirm({
    title: op === '訂正' ? '伝票の訂正' : '伝票の削除',
    message: `この伝票から減価償却に登録した固定資産・備品のデータ（${hit.map((h) => `${h.kind} ${h.code} ${h.name}`).join('、')}）は、データの整合性を保つため削除します。${op === '訂正' ? '\n訂正したあとに、もう一度登録してください。' : ''}`,
    okLabel: op === '訂正' ? '削除して訂正する' : '削除する',
    cancelLabel: 'キャンセル',
    danger: true,
  });
  if (!ok) return false;
  const codes = (k: Linked['kind']) => new Set(hit.filter((h) => h.kind === k).map((h) => h.code));
  const a = codes('資産'), e = codes('備品');
  const assets = depKept.get('assets') as { code: string }[] | undefined;
  if (assets && a.size) depKept.set('assets', assets.filter((x) => !a.has(x.code)));
  const equips = depKept.get('equips') as { code: string }[] | undefined;
  if (equips && e.size) depKept.set('equips', equips.filter((x) => !e.has(x.code)));
  ids.forEach((id) => links.delete(id));
  return true;
}
