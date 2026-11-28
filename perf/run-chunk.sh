#!/bin/sh
# usage: perf/run-chunk.sh <profile> <minutes> <tag>   (needs PW_BROWSERS and PW_LIBS dirs)
export PLAYWRIGHT_BROWSERS_PATH="$PW_BROWSERS" LD_LIBRARY_PATH="$PW_LIBS/root/usr/lib/x86_64-linux-gnu:$PW_LIBS/root/lib/x86_64-linux-gnu"
exec node perf/baseline.mjs --profile "$1" --minutes "$2" --tag "$3"
