// 発表の口（talk）の形。スライドの枠と iPad の発表者の画面（remote/talk/pad.html）の間を、計算する機械の API が中継する。形はスライドの枠を持つ svx-kit が決める。型だけなので、動かすときに svx-kit は要らない。
export type { TalkCommand, TalkDeck, TalkReply, TalkRequest, TalkSlide } from 'svx-kit/slides/talk';
