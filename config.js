// Firebase 웹 설정값. 비밀번호가 아니라 웹페이지에 공개되는 식별값이며, 접근 제한은 firebase-rules.json 규칙이 맡는다.
export const firebaseConfig = {
  apiKey: 'AIzaSyCWlSA8BVnbaTNoBMEC_kAD4KEnu5ZTdxs',
  authDomain: 'triplan-28ee0.firebaseapp.com',
  databaseURL: 'https://triplan-28ee0-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'triplan-28ee0',
  storageBucket: 'triplan-28ee0.firebasestorage.app',
  messagingSenderId: '190246568293',
  appId: '1:190246568293:web:f9f721a653bedc92bb218c',
};
// 구글맵 짧은 링크를 펴주는 중계 서버 (relay/worker.js). 비우면 짧은 링크는 저장만 한다.
export const relayUrl = 'https://trip-map-link.triplan-friends.workers.dev/';
