# finish.sh <film> <P|L>: frames + sound -> the files to post
f=$1; a=$2; case $f in sim) D=21.923; T=pitch-simulator; C=${3:-0640};; room) D=22.5; T=data-room; C=${3:-0675};; esac
CM="scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709"
enc(){ # crop/scale, bitrate cap, buffer, output
 nice ffmpeg -v error -y -framerate 60 -i out/$f$a/%05d.jpg -i ${f}_m.wav -vf "$1,$CM,tpad=stop_mode=clone:stop_duration=4,format=yuv420p" -t $D -c:v libx264 -profile:v high -preset medium -crf 17 -maxrate $2 -bufsize $3 -g 60 -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv -c:a aac -b:a 320k -ar 48000 -movflags +faststart final/$4; }
if [ $a = P ]; then enc crop=2160:3840:0:0 32M 64M $T-instagram-4k.mp4; enc crop=2160:3840:60:60 32M 64M $T-tiktok-4k.mp4
else enc crop=3840:2160:0:0 32M 64M $T-x-4k.mp4; enc "scale=1920:1080:flags=lanczos" 14M 28M $T-x-1080p.mp4; fi
echo "FINISHED $f $a"
