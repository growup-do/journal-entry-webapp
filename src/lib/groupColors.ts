// 機能の分類ごとの色（ホームの機能一覧と左のメニューで共通）

/** 分類のアイコンを囲む色。既存システムの上部のボタンの色（機能のまとまりごとの色）を踏襲する。
 *  既存のユーザーは色で機能を覚えているため（入力＝緑、仕訳元帳＝薄紫、推移＝橙、試算対比＝水色、調査＝薄茶、減価償却＝青緑、法人印刷＝茶）。
 *  bg＝既存のボタンの地の色、ink＝既存のボタンの文字の色（白地で読みにくい橙・薄紫だけ少し濃くする）。既存に色のない設定は灰色 */
export const GROUP_COLORS: Record<string, { bg: string; ink: string }> = {
  input: { bg: '#c7ed9b', ink: '#006736' },
  ledger: { bg: '#ccc4f9', ink: '#4f49b8' },
  trend: { bg: '#ffd99c', ink: '#b85a00' },
  compare: { bg: '#a8ebf6', ink: '#445893' },
  print: { bg: '#dbcbba', ink: '#8c4b17' },
  // 小口・預金は既存のボタンに色がないので、ほかの分類と見分けられる黄色にする
  cash: { bg: '#f5e79a', ink: '#7a5f00' },
  dep: { bg: '#a7e4d9', ink: '#0b6f5b' },
  audit: { bg: '#f3cfa7', ink: '#825002' },
  's-master': { bg: '#e3e8ec', ink: '#4d5b68' },
  's-config': { bg: '#e3e8ec', ink: '#4d5b68' },
  's-register': { bg: '#e3e8ec', ink: '#4d5b68' },
  's-maint': { bg: '#e3e8ec', ink: '#4d5b68' },
};
