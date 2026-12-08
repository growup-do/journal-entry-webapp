// プロトタイプ確認用の表示（権限の表示確認・プロトタイプ確認用・メモを置く・確認メモ）を、まとめて表示／非表示にする。
//   画面を見るときに邪魔にならないよう、右下にまとめて置き、非表示にできる。
//   非表示のあいだは、右下にマウスを載せたときだけ「確認用の表示」を戻すボタンを出す。
//   状態はブラウザに覚える（読み込み直しても続く）。

import { useSyncExternalStore } from 'react';

const KEY = 'proto-dock-hidden';
let hidden = (() => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } })();
const subs = new Set<() => void>();

export function setProtoDockHidden(v: boolean) {
  hidden = v;
  try { localStorage.setItem(KEY, v ? '1' : '0'); } catch { /* ignore */ }
  subs.forEach((f) => f());
}
export function useProtoDockHidden(): boolean {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => hidden);
}
