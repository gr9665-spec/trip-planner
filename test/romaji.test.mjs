import test from 'node:test';
import assert from 'node:assert/strict';
import { inJapan, romajiToKorean as k } from '../romaji.js';
test('일본 지명 한글로', () => {
  for (const [a, b] of [['Rurikō-chō', '루리코초'], ['Shinsakaemachi', '신사카에마치'], ['Meieki 3-chōme', '메이에키 3초메'], ['Sakae', '사카에'], ['Nakagawa', '나카가와'], ['Tokyo', '도쿄'], ['Kitano Shrine', '기타노 신사'], ['FamilyMart', '패밀리마트'], ['Wakamiya Odori Park', '와카미야 오도리 공원'], ['Kyōto', '교토'], ['Sapporo', '삿포로'],
    ['Tsurumai', '쓰루마이'], ['Chikusa', '지쿠사'], ['Shimbashi', '신바시'], ['Sakura-dōri', '사쿠라도리'], ['Hommachi', '혼마치'], ['Kanda', '간다'], ['Fushimi', '후시미'], ['Nishiki-dori Avenue', '니시키도리'],['Nakagawa Canal', '나카가와 운하']]) assert.equal(k(a), b, a);
  for (const x of ['Subway', 'primary', 'Nagoya Expressway', '153', '名古屋', 'Mode Tailor', '']) assert.equal(k(x), null, x);
});
test('일본 안의 조각만', () => { assert.equal(inJapan(12, 3605, 1616), true); assert.equal(inJapan(12, 3492, 1586), false); assert.equal(inJapan(4, 14, 6), false); });
