// Default configuration for Video Splitter & Mini Editor
const CONFIG = {
  defaultSplitSeconds: 600,          // 10 minutes
  presetMinutes: [5, 10, 15, 20],    // preset pills
  thumbSecond: 5,                    // thumbnail capture time
  ffmpegSrc: 'https://unpkg.com/@ffmpeg/ffmpeg@0.11.6/dist/ffmpeg.min.js',
  corePath: 'https://unpkg.com/@ffmpeg/core@0.11.0/dist/ffmpeg-core.js',
  editor: {
    text: '', textColor: '#FFFFFF', pill: 'none', fontSize: 48,  // font size in px at 720px output width
    textX: 0.5, textY: 0.8,          // text centre as fraction of frame
    brightness: 0, contrast: 1, bw: false,
    ratio: '16:9', fit: 'cover'
  },
  // Output sizes per aspect ratio
  sizes: { '16:9': [1280, 720], '9:16': [720, 1280], '1:1': [720, 720] }
};
