#!/usr/bin/env bash
# test-all.sh — smoke test semua endpoint simple-ytapi (33 rute)
#
# Pakai:
#   ./test-all.sh                          # default http://localhost:3000
#   ./test-all.sh https://domain-kamu      # base URL bisa diganti
#   BASE_URL=https://domain-kamu ./test-all.sh
#   API_KEY=xxx ./test-all.sh https://domain-kamu   # kalau server pakai auth
#
# Exit code 0 kalau semua lolos, 1 kalau ada yang gagal.
set -u

BASE_URL="${1:-${BASE_URL:-http://localhost:3000}}"
BASE_URL="${BASE_URL%/}"
API_KEY="${API_KEY:-}"
MAXTIME="${MAXTIME:-60}"

PASS=0; FAIL=0; FAILED=()
TMPDIR_TEST=$(mktemp -d)
trap 'rm -rf "$TMPDIR_TEST"' EXIT

auth_args=()
if [ -n "$API_KEY" ]; then
  auth_args=(-H "X-API-Key: $API_KEY")
fi

# run <name> <path> [max_seconds] [method]
run() {
  local name="$1" path="$2" max="${3:-$MAXTIME}" method="${4:-GET}"
  local out="$TMPDIR_TEST/resp_$name.json"
  local res code t size summary
  res=$(curl -s -m "$max" -X "$method" "${auth_args[@]}" -o "$out" -w '%{http_code} %{time_total}' "$BASE_URL$path")
  code=${res% *}; t=${res#* }
  size=$(wc -c < "$out" 2>/dev/null || echo 0)
  summary=$(node -e '
    const fs=require("fs");const f=process.argv[1];
    try{const j=JSON.parse(fs.readFileSync(f,"utf8"));
      let info=[];
      info.push("success="+j.success);
      if(j.error) info.push("error="+JSON.stringify(j.error).slice(0,140));
      for(const k of ["total","winner"]) if(j[k]!==undefined) info.push(k+"="+(Array.isArray(j[k])?j[k].length:JSON.stringify(j[k]).slice(0,40)));
      if(j.results) info.push("results="+j.results.length);
      if(j.comments) info.push("comments="+j.comments.length);
      if(j.videos) info.push("videos="+j.videos.length);
      if(j.suggestions) info.push("suggestions="+j.suggestions.length);
      if(j.sections) info.push("sections="+j.sections.length);
      if(j.moods) info.push("moods="+j.moods.length);
      if(j.tracks) info.push("tracks="+j.tracks.length);
      if(j.continuation) info.push("cont=yes");
      if(j.channel&&j.channel.handle) info.push("handle="+j.channel.handle);
      if(j.track&&j.track.bestAudio) info.push("bestAudio="+(j.track.bestAudio.itag||"?"));
      if(j.track&&j.track.best) info.push("best="+(j.track.best.itag||"?"));
      if(j.lyrics) info.push("source="+j.lyrics.source+" plain="+(j.lyrics.plainLyrics?j.lyrics.plainLyrics.length:0));
      if(j.resolved) info.push("resolved="+JSON.stringify(j.resolved).slice(0,90));
      if(j.failures && j.failures.length) info.push("failures="+JSON.stringify(j.failures).slice(0,120));
      if(j.details) info.push("details="+JSON.stringify(j.details).slice(0,120));
      console.log(info.join(" "));
    }catch(e){try{console.log("NONJSON "+JSON.stringify(fs.readFileSync(f,"utf8").slice(0,100)));}catch(_){console.log("NOFILE");}}
  ' "$out" 2>&1)
  if [ "$code" = "200" ]; then
    PASS=$((PASS+1))
    printf 'OK   %-22s %s %6ss %8sB  %s\n' "$name" "$code" "$t" "$size" "$summary"
  else
    FAIL=$((FAIL+1)); FAILED+=("$name($code)")
    printf 'FAIL %-22s %s %6ss %8sB  %s\n' "$name" "$code" "$t" "$size" "$summary"
  fi
}

echo "== simple-ytapi endpoint test =="
echo "Base: $BASE_URL"
echo

run api_root        "/api/"
run health          "/api/health"
run search_all      "/api/search?q=lofi"
run search_video    "/api/search/video?q=lofi"
run search_channel  "/api/search/channel?q=lofi%20girl"
run search_playlist "/api/search/playlist?q=lofi"
run search_shorts   "/api/search/shorts?q=funny%20cats"
run video           "/api/video?id=dQw4w9WgXcQ"
run comments        "/api/video/comments?id=dQw4w9WgXcQ"
run channel         "/api/channel?id=@MrBeast"
run channel_videos  "/api/channel/videos?id=@MrBeast"
run channel_shorts  "/api/channel/videos?id=@MrBeast&tab=shorts"
run playlist        "/api/playlist?id=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI"
run trending        "/api/trending?region=ID"
run m_search        "/api/music/search?q=coldplay&filter=songs"
run m_search_all    "/api/music/search?q=coldplay"
run m_suggest       "/api/music/suggestions?q=cold"
run m_song          "/api/music/song?id=9qnqYL0eNNI"
run m_artist        "/api/music/artist?id=UCIaFw5VBEK8qaW6nRpx_qnw"
run m_album         "/api/music/album?id=MPREb_oBucXyijinj"
run m_playlist      "/api/music/playlist?id=PLfOOT_t91UDhq6JJO_U4PqqcBISJvJP1W"
run m_home          "/api/music/home"
run m_explore       "/api/music/explore"
run m_charts        "/api/music/charts"
run m_moods         "/api/music/moods"
run m_lyrics        "/api/music/lyrics?artist=Coldplay&title=Viva%20la%20Vida"
run m_bgplaylist    "/api/music/bgplaylist"
run m_stream        "/api/music/stream?id=9qnqYL0eNNI"
run m_audio         "/api/music/audio?id=9qnqYL0eNNI"

# mood: ambil browseId+params dari respons moods_working
MOOD_FILE="$TMPDIR_TEST/resp_m_moods.json"
if [ -f "$MOOD_FILE" ]; then
  MOOD_Q=$(node -e '
    const fs=require("fs");
    try{const j=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));
      const m=(j.moods||[])[0];
      if(m&&m.browseId&&m.params) console.log("browseId="+encodeURIComponent(m.browseId)+"&params="+encodeURIComponent(m.params));
    }catch(e){}
  ' "$MOOD_FILE" 2>/dev/null)
  if [ -n "$MOOD_Q" ]; then
    run m_mood "/api/music/mood?$MOOD_Q"
  else
    echo "SKIP m_mood (tidak dapat browseId/params dari /music/moods)"
  fi
fi

run d_v1        "/api/download/v1?url=https://youtu.be/dQw4w9WgXcQ&type=video&quality=720" 60
run d_v2_video  "/api/download/v2?url=https://youtu.be/dQw4w9WgXcQ&type=video&quality=720" 60
run d_v2_audio  "/api/download/v2?url=https://youtu.be/dQw4w9WgXcQ&type=audio&quality=128" 60
run d_v3        "/api/download/v3?url=https://youtu.be/dQw4w9WgXcQ&type=video" 60
run d_all       "/api/download/all?url=https://youtu.be/dQw4w9WgXcQ&type=audio" 90

# stream proxy: HEAD (metadata) + Range kecil + MP3 mini
run stream_head "/api/download/stream?id=dQw4w9WgXcQ&type=video" 60 HEAD
HEADERS=$(curl -s -I -m 30 "${auth_args[@]}" "$BASE_URL/api/download/stream?id=dQw4w9WgXcQ&type=video" 2>/dev/null)
RANGE_CODE=$(curl -s -m 60 "${auth_args[@]}" -o /dev/null -w '%{http_code}' -H 'Range: bytes=0-1023' "$BASE_URL/api/download/stream?id=dQw4w9WgXcQ&type=video" 2>/dev/null)
if [ "$RANGE_CODE" = "206" ]; then
  PASS=$((PASS+1)); printf 'OK   %-22s %s (Range 0-1023)\n' stream_range "$RANGE_CODE"
else
  FAIL=$((FAIL+1)); FAILED+=("stream_range($RANGE_CODE)")
  printf 'FAIL %-22s %s (Range 0-1023, diharapkan 206)\n' stream_range "$RANGE_CODE"
fi
# MP3 hasil transcode tidak bisa di-range (Accept-Ranges: none) -> terima 200
MP3_CODE=$(curl -s -m 90 "${auth_args[@]}" -o /dev/null -w '%{http_code}' -H 'Range: bytes=0-2047' "$BASE_URL/api/download/stream?id=dQw4w9WgXcQ&format=mp3&bitrate=128" 2>/dev/null)
if [ "$MP3_CODE" = "200" ] || [ "$MP3_CODE" = "206" ]; then
  PASS=$((PASS+1)); printf 'OK   %-22s %s (MP3 transcode)\n' stream_mp3 "$MP3_CODE"
else
  FAIL=$((FAIL+1)); FAILED+=("stream_mp3($MP3_CODE)")
  printf 'FAIL %-22s %s (MP3 transcode, diharapkan 200)\n' stream_mp3 "$MP3_CODE"
fi

echo
echo "== Ringkasan: PASS=$PASS FAIL=$FAIL =="
if [ "$FAIL" -gt 0 ]; then
  echo "Gagal: ${FAILED[*]}"
  exit 1
fi
echo "Semua endpoint OK."
