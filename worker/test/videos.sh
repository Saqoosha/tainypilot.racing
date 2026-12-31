#!/bin/sh
# Makes the videos that the tests use, in test/videos/ (about 30 MB, git ignores them). Needs ffmpeg with libx264 and libx265.
set -e
cd "$(dirname "$0")"; mkdir -p videos; cd videos
# 600 frames with their number as ten black or white bars. Many frames are missing: the time stamps are uneven on purpose, num.json has them.
node -e 'console.log(JSON.stringify(Array.from({ length: 600 }, (_, n) => (n + Math.floor(n / 3.5) + 4 * Math.floor(n / 101)) / 60)))' > num.json
BARS="color=black:s=320x240:r=60,trim=end_frame=600,format=gray,geq=lum='if(between(Y,60,179)*mod(floor(N/pow(2,floor(X/32))),2),235,16)',setpts='(N+floor(N/3.5)+4*floor(N/101))/60/TB',format=yuv420p"
ffmpeg -v error -y -f lavfi -i "$BARS" -fps_mode passthrough -enc_time_base 1/90000 -video_track_timescale 90000 -c:v libx264 -crf 18 num_h264.mp4
ffmpeg -v error -y -f lavfi -i "$BARS" -fps_mode passthrough -enc_time_base 1/90000 -c:v libx265 -x265-params log-level=error -crf 18 num_h265.ts
# More than one upload part of 16 MB, 30.0 s.
ffmpeg -v error -y -f lavfi -i "testsrc2=s=1920x1080:r=60:d=30" -pix_fmt yuv420p -c:v libx264 -preset veryfast -b:v 8M -minrate 8M -maxrate 8M -bufsize 8M -x264-params nal-hrd=cbr big.mp4
# A format that browsers do not open.
ffmpeg -v error -y -f lavfi -i "testsrc2=s=320x240:r=60:d=2" -c:v mjpeg frames.avi
ls -l
