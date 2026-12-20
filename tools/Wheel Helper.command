#!/bin/bash
# Double-click this to let the game see a racing wheel on a Mac (Safari cannot see one by itself).
# Leave the window open while you play; close it when you are done.
cd "$(dirname "$0")"
exec python3 wheel_helper.py
