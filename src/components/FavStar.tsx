// 帳票名の横の ★（お気に入り帳票の登録・解除。確認メモ #591・#598）
//   帳票の印刷の一覧と別紙の一覧で同じ見た目にする。未登録の ★ は行にマウスを載せると出る。

export const STAR_CSS = '[data-report-row]:hover [data-report-star],[data-report-star]:focus-visible{opacity:1!important}[data-report-star]:not([data-on]):hover{color:#9aa5b1!important}';

export function FavStar({ id, name, on, onToggle }: { id: string; name: string; on: boolean; onToggle: () => void }) {
  return (
    <button type="button" data-report-star={id} data-on={on || undefined} onClick={onToggle} aria-pressed={on} aria-label={(on ? 'お気に入り帳票から外す：' : 'お気に入り帳票に追加：') + name} title={on ? 'お気に入り帳票から外します' : 'お気に入り帳票に追加します'} style={{ flex: 'none', width: 24, height: 24, marginTop: 6, padding: 0, border: 'none', borderRadius: 6, background: 'transparent', color: on ? '#d9a520' : '#c5cbd1', fontSize: 16, lineHeight: 1, cursor: 'pointer', fontFamily: 'inherit', opacity: on ? 1 : 0, transition: 'opacity .12s, color .12s' }}>★</button>
  );
}
