#!/usr/bin/env bash
# Smoke test of a release APK on a booted Android emulator or device: installs
# it, opens the home screen, plays a few seconds of each game in practice mode
# and opens the ranking and name screens. Fails on a crash, a JavaScript error
# or a screen that never shows up. Screenshots and the app's log go to the
# output directory.
#
# Usage: android-smoke.sh <apk> <output dir>
set -Eeuo pipefail
trap 'echo "::error title=Android smoke test::Line $LINENO failed: $BASH_COMMAND"' ERR

apk=$1
out=$2
package=com.rankedgames.app
app_name='Ranked Games'
mkdir -p "$out"

shots=0
shot() {
  shots=$((shots + 1))
  adb exec-out screencap -p > "$out/$(printf %02d "$shots")-$1.png" || true
}

fail() {
  echo "::error title=Android smoke test::$*"
  shot failure
  exit 1
}

running() {
  adb shell pidof "$package" > /dev/null
}

# Reads the screen into $out/screen.xml, or says why not in $read_error.
# uiautomator waits for a second with no changes on screen, so this fails
# while something keeps moving, such as a clock.
read_error=''
read_screen() {
  read_error=$(timeout 30 adb shell uiautomator dump /sdcard/screen.xml 2>&1 | tr -d '\r') || return 1
  [[ $read_error == *"dumped to"* ]] || return 1
  read_error=''
  adb exec-out cat /sdcard/screen.xml > "$out/screen.xml"
}

# The window in front, as the window manager names it.
focus() {
  adb shell dumpsys window | grep -m 1 -oE 'mCurrentFocus=Window\{[^}]*\}' || true
}

# A rough picture of the screen in the log, one character per block, from
# dark to light.
picture() {
  adb exec-out screencap > "$out/screen.raw" || return 0
  python3 - "$out/screen.raw" <<'PY' || true
import struct, sys
data = open(sys.argv[1], 'rb').read()
width, height = struct.unpack_from('<II', data)
pixels = memoryview(data)[len(data) - width * height * 4:]
cols, rows, ramp = 54, 36, ' .:-=+*#%@'
for row in range(rows):
    line = ''
    for col in range(cols):
        total = count = 0
        for y in range(row * height // rows, (row + 1) * height // rows, 8):
            for x in range(col * width // cols, (col + 1) * width // cols, 4):
                i = (y * width + x) * 4
                total += pixels[i] + pixels[i + 1] + pixels[i + 2]
                count += 3
        line += ramp[min(len(ramp) - 1, total * len(ramp) // (count * 256))]
    print('|' + line + '|')
PY
}

# The texts and accessibility labels on the screen last read, one per line.
screen_texts() {
  grep -oE '(text|content-desc)="[^"]+"' "$out/screen.xml" |
    sed -E 's/^[a-z-]+="(.*)"$/\1/' |
    awk '!seen[$0]++'
}

# see <name> <text>...: waits until the screen shows every text, then keeps
# a screenshot named <name>. With busy=1, a screen that never keeps still
# long enough to be read passes once the app is in front, and its picture
# goes to the log instead.
see() {
  local name=$1 texts='' dialog found still=0 deadline=$((SECONDS + 90))
  shift
  while ((SECONDS < deadline)); do
    running || fail "The app closed before the $name screen showed up"
    if read_screen; then
      texts=$(screen_texts || true)
      # A busy emulator can leave a system app's "isn't responding" dialog
      # on top. Close it, unless it is about this app.
      if grep -qF "isn't responding" <<< "$texts"; then
        dialog=$(grep -F "isn't responding" <<< "$texts" | head -n 1)
        [[ $dialog != "$app_name isn't responding" ]] || fail "$dialog"
        echo "Closing a system dialog: $dialog"
        tap 'Close app'
        sleep 2
        continue
      fi
      found=1
      for text in "$@"; do
        grep -qxF -- "$text" <<< "$texts" || found=0
      done
      if ((found)); then
        shot "$name"
        echo "✓ $name: $(paste -sd '|' <<< "$texts")"
        return 0
      fi
    elif [[ $read_error == *"could not get idle state"* ]]; then
      still=$((still + 1))
      if ((${busy:-0} && still >= 3)) && [[ $(focus) == *"$package/"* ]]; then
        shot "$name"
        echo "✓ $name: in front, never still long enough to read:"
        picture
        return 0
      fi
    fi
    sleep 1
  done
  picture
  fail "The $name screen never showed \"$*\". Read: $(paste -sd '|' <<< "${texts:-$read_error}"). In front: $(focus)"
}

# tap <text>: taps the middle of the view with this text or label, on the
# screen last read.
tap() {
  local node x1 y1 x2 y2
  node=$(grep -oE "(text|content-desc)=\"$1\"[^>]*" "$out/screen.xml" | head -n 1 || true)
  [[ -n $node ]] || fail "Nothing to tap with the text \"$1\""
  read -r x1 y1 x2 y2 <<< "$(grep -oE 'bounds="[^"]+"' <<< "$node" | grep -oE '[0-9]+' | paste -sd ' ')"
  adb shell input tap $(((x1 + x2) / 2)) $(((y1 + y2) / 2))
}

# launch <am start arguments>...: starts the app afresh and prints how long it took.
launch() {
  adb shell am force-stop "$package"
  adb shell am start -W "$@" | tr -d '\r' | grep -E '^(Status|TotalTime)' | paste -sd ' ' || true
}

# The app's log: JavaScript messages, crashes, native crashes and freezes.
report() {
  local log=$out/logcat.txt
  kill "$logcat" 2> /dev/null || true
  echo '--- JavaScript log'
  grep -E ' ReactNativeJS: ' "$log" | cut -c 1-400 || true
  problems=$(grep -E "Process: $package|>>> $package <<<|ANR in $package| E ReactNativeJS: " "$log" || true)
  if [[ -n $problems ]]; then
    echo '--- Crashes and errors'
    grep -E ' [EF] (AndroidRuntime|DEBUG|ReactNativeJS|ActivityManager) *: ' "$log" |
      cut -c 1-300 | head -n 200 || true
  fi
}

size=$(adb shell wm size | tr -d '\r' | tail -n 1 | grep -oE '[0-9]+x[0-9]+')
width=${size%x*}
height=${size#*x}

adb logcat -c
adb logcat -v threadtime > "$out/logcat.txt" 2>&1 &
logcat=$!
problems=''
trap report EXIT

adb install -r "$apk" > /dev/null
echo "Installed $(basename "$apk") on Android $(adb shell getprop ro.build.version.release | tr -d '\r'), screen $size"

# Plays: what the player does once the game starts.
play_reaction() {
  for _ in 1 2 3 4; do
    adb shell input tap $((width / 2)) $((height / 2))
    sleep 1
  done
}

play_keypad() {
  for column in 1 3 5 1 3; do
    adb shell input tap $((width * column / 6)) $((height * 17 / 20))
    sleep 0.6
  done
}

play_dodge() {
  local y=$((height * 3 / 4))
  adb shell input swipe $((width / 2)) "$y" $((width / 5)) "$y" 400
  adb shell input swipe $((width / 5)) "$y" $((width * 4 / 5)) "$y" 600
  adb shell input swipe $((width * 4 / 5)) "$y" $((width / 2)) "$y" 400
}

# practice <game id> <game name> <play function>: opens the game's practice
# screen, starts it and plays for a few seconds.
practice() {
  local id=$1 name=$2 play=$3
  launch -a android.intent.action.VIEW -d "rankedgames://practice/$id" "$package"
  see "practice-$id" "$name" 'Empezar'
  tap 'Empezar'
  sleep 4 # the 3-2-1 countdown
  running || fail "The app closed when $name started"
  "$play"
  shot "playing-$id"
  sleep 2
  running || fail "The app closed while playing $name"
  echo "✓ played $name:"
  picture
}

# The home screen has a clock ticking every second.
launch -n "$package/.MainActivity"
busy=1 see home 'Retos de hoy' 'Reflejos' 'Practicar Reflejos'

practice reaction 'Reflejos' play_reaction
practice math 'Cálculo rápido' play_keypad
practice digits 'Memoria numérica' play_keypad
practice dodge 'Esquiva' play_dodge

launch -a android.intent.action.VIEW -d 'rankedgames://leaderboard/reaction' "$package"
see leaderboard 'Ranking de hoy'

launch -a android.intent.action.VIEW -d 'rankedgames://profile' "$package"
see profile 'Tu nombre'

sleep 1
report
trap - EXIT
[[ -z $problems ]] || fail 'The app logged a crash or a JavaScript error, shown above'
echo "✓ No crash or JavaScript error in $(wc -l < "$out/logcat.txt") lines of log"
