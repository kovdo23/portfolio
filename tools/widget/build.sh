#!/usr/bin/env bash
# A Widget alkalmazás webes változatának újrafordítása.
# Előtte:  source ~/emsdk/emsdk_env.sh     Futtatás:  bash tools/widget/build.sh
set -e
IDE="$(cd "$(dirname "$0")" && pwd)"
KI="$IDE/../../widget_app"
MUNKA="$(mktemp -d)"
git clone -q https://github.com/kovdo23/Widget_App_Project "$MUNKA/src"
cd "$MUNKA/src"
git checkout -q c599d86ed11d1db035755ee883f6921d7bd8a002   # erre a változatra készült a folt
git apply --ignore-whitespace "$IDE/web.patch"
mkdir obj
F="-Os -std=c++17 -sUSE_SDL=2 -sUSE_SDL_TTF=2 -I. -Igraphicslib"
pids=()
for f in main jatekmester window widgets button menu textinput textwidget intwidget CounterWidget graphicslib/graphics; do
  em++ $F -c $f.cpp -o obj/$(basename $f).o & pids+=($!)
done
for p in "${pids[@]}"; do wait $p; done
em++ -Os -sUSE_SDL=2 -sUSE_SDL_TTF=2 -sALLOW_MEMORY_GROWTH -sENVIRONMENT=web \
  -sEXPORTED_RUNTIME_METHODS=FS,ENV,ccall -sEXPORTED_FUNCTIONS=_main,_malloc,_free \
  --preload-file LiberationSans-Regular.ttf --preload-file adatok.txt obj/*.o -o "$KI/index.js"
