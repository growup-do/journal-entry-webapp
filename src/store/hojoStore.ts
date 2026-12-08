// 補助金事業等収益明細書の明細データ（確認メモ #524）
//   伝票入力で補助金収益の伝票を登録し、明細書への登録画面で「登録する」を選んだ金額を1件ずつためる。
//   別紙の「補助金事業等収益明細書」の設定・編集は、開いたときにここの明細を見本の明細の後ろに並べる。
//   プロトタイプなので画面を読み込み直すと消える（寄附金の donationStore と同じ）。

export interface HojoRow {
  /** 科目名 */
  acct: string;
  /** 入力区分（名前だけ。例 チャイルド保育園） */
  division: string;
  /** 月（例 8月） */
  month: string;
  seq: string;
  /** 区分（科目マスターから。例 保育事業） */
  kubun: string;
  /** 交付目的（交付目的による集計）／交付団体及び交付の目的（明細による集計） */
  purpose: string;
  /** 明細データで選んだ種類（交付金額として登録／利用者からの収益として登録） */
  kind: '交付金額' | '利用者からの収益';
  grant: number;
  user: number;
  kokko: number;
}

let rows: HojoRow[] = [];

export function addHojo(list: HojoRow[]) {
  rows = [...rows, ...list];
}
export function getHojo(): HojoRow[] {
  return rows;
}
/** 別紙の表の 1 行（列の並びは HOJO_COLS） */
export const hojoToCells = (r: HojoRow): string[] => [r.acct, r.division, r.month, r.seq, r.kubun, r.purpose, r.kind, String(r.grant), String(r.user), String(r.kokko)];
