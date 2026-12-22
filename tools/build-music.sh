#!/bin/sh
# Собирает audio/music-loop.mp3 из исходной записи (исходник не меняется). Нужен ffmpeg.
#
# Запись: 120 ударов в минуту, 0–0,5 с тишина, последний аккорд (до мажор) на 57,0 с,
# затем затухание и тишина. Второй проход накладывается со сдвигом 56,46 с: тихое
# вступление идёт поверх затухающего аккорда, а его сильная доля (тоже до мажор)
# приходит ровно через такт после аккорда. Ни одна фраза не обрезана.
#
# Файл длиннее одного круга: игра начинает с чистого вступления, а повторяет участок
# от LOOP_START длиной LOOP_LENGTH (game/audio.js). Звук вокруг обеих границ одинаков,
# поэтому задержка, которую добавляет mp3, стык не портит.
set -e
cd "$(dirname "$0")/../audio"
SHIFT=2489886   # 56,46 с × 44100
ffmpeg -v error -y -i Winter_s_Quiet_Secret.mp3 -filter_complex "
  [0:a]aresample=44100,atrim=start=0.48,asetpts=PTS-STARTPTS,volume=-5dB,asplit[a][b];
  [b]adelay=${SHIFT}S:all=1[c];
  [a][c]amix=inputs=2:normalize=0:duration=longest,atrim=end=60.2,afade=t=in:d=0.02[out]" \
  -map "[out]" -map_metadata -1 -c:a libmp3lame -b:a 160k music-loop.mp3
