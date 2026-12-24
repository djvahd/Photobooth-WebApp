// Jenis rekaman MP4 (H.264) yang didukung browser ini, atau null. big = lebih besar dari 720p, butuh level H.264 lebih tinggi.
const SMALL = ['video/mp4;codecs=avc1.42E01F']
const BIG = ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.4D0028', 'video/mp4;codecs=avc1.42E028']

export const mp4Type = big => (globalThis.MediaRecorder
  ? [...(big ? BIG : SMALL), 'video/mp4;codecs=avc1', 'video/mp4'].find(t => MediaRecorder.isTypeSupported(t)) || null
  : null)
