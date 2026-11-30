// 国庫補助金等特別積立金明細書のデータ（確認メモ #501）
//   伝票入力で国庫補助金等特別積立金の科目を使う伝票を登録し、明細書への登録画面で「登録する」を選んだ金額を1件ずつためる。
//   別紙の「国庫補助金等特別積立金明細書」の明細入力は、開いたときにここの明細を見本の明細の後ろに並べる。
//   プロトタイプなので画面を読み込み直すと消える（寄附金の donationStore と同じ）。

/** 補助金の種類（決算附属明細書設定の「合計タイトル」の既定と同じ） */
export const KOKKO_KINDS = ['国庫補助金', '都道府県補助金', '市町村補助金', 'その他の補助金'];

export interface KokkoRow {
  /** 区分並びに積立・取崩の事由 */
  reason: string;
  kind: string;
  /** 積立額（取崩のときは 0） */
  add: number;
  /** 取崩額（積立のときは 0） */
  take: number;
}

let rows: KokkoRow[] = [];

export function addKokko(list: KokkoRow[]) {
  rows = [...rows, ...list];
}
export function getKokko(): KokkoRow[] {
  return rows;
}
/** 科目から、積立か取崩かを決める */
export const kokkoSide = (kari: string, kashi: string): '積立' | '取崩' => (/取崩/.test(kari + kashi) ? '取崩' : '積立');
